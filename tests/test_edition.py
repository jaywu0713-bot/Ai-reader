import json
from datetime import UTC, datetime, timedelta

from ai_radar.analysis import MockLLMProvider, generate_module_digests, run_analysis_pipeline
from ai_radar.models import RawItem
from ai_radar.processing import clean_items
from ai_radar.processing.edition import Memory, curate, history_memory
from ai_radar.snapshot import export_snapshot
from ai_radar.storage import SQLiteStorage

NOW = datetime.now(UTC)


def post(title, slug="one", days=0, official=True):
    return clean_items(
        [
            RawItem(
                title=title,
                url="https://example.org/" + slug,
                category="company" if official else "media",
                source_id="openai-news" if official else "press",
                credibility_tier="official" if official else "mainstream_media",
                summary="Available via the API.",
                published_at=NOW - timedelta(days=days),
            )
        ]
    )[0]


def test_history_rerun_stays_new_until_next_utc_day(tmp_path):
    path = tmp_path / "history.json"
    title = "OpenAI releases GPT-5.2"
    published = datetime(2026, 1, 2, 1, tzinfo=UTC)
    item = post(title)
    item.published_at = published
    row = item.model_dump(mode="json")
    row["original_url"] = item.canonical_url
    path.write_text(json.dumps([{"generated_at": "2026-01-01T18:00:00-08:00", "items": [row]}]))

    for hours, expected in [(22, "new"), (23, "repeat")]:
        now = published + timedelta(hours=hours)
        rows, _ = curate([item.model_copy(deep=True)], history_memory(path, now), now)
        assert rows[0].raw_metadata["event"]["status"] == expected


def test_translated_event_update_and_repost(tmp_path):
    rows, stats = curate(
        [post("OpenAI releases GPT-5.2", days=1), post("OpenAI 发布 GPT-5.2", "two", 1, False)],
        Memory(),
        NOW,
    )
    assert stats["merged"] == 1 and len(rows[0].related_sources) == 2
    with SQLiteStorage(tmp_path / "a.db") as store:
        store.upsert_items(rows, edition=(NOW, stats))
        assert len(run_analysis_pipeline(store, MockLLMProvider())) == 1
        assert len(generate_module_digests(store, from_events=True)) == 1
        snapshot = export_snapshot(store, tmp_path / "snapshot.json")
        memory = Memory()
        memory.remember(snapshot["items"][0])
        current, counts = curate(
            [post("GPT-5.2 正式发布", "three"), post("GPT-5.2 API 价格下调至 $2", "four")],
            memory,
            NOW,
        )
        assert counts["repeat"] == counts["update"] == 1
        change = current[1].raw_metadata["event"]
        assert change["brief_eligible"] and "$2" in change["delta"]
        assert change["previous_url"].endswith("/one")
        store.upsert_items(current, edition=(datetime.now(UTC), counts))
        assert [a.item_id for a in run_analysis_pipeline(store, MockLLMProvider())] == [
            current[1].id
        ]
        assert len(export_snapshot(store, tmp_path / "snapshot.json")["items"]) == 2


def test_recency_noise_and_variants():
    unknown = post("Published without date", "unknown")
    unknown.published_at = None
    rows, c = curate(
        [
            unknown,
            post("Sponsored post: GPT-6", "ad"),
            post("GPT-6 launch", "old", 45),
            post("DeepSeek-V4.1-Flash-1214 更新"),
            post("DeepSeek-V4.1-Flash-1017 更新", "two"),
            post("Gemini 发布", "future", -1),
            post("Read More", "empty"),
        ],
        Memory(),
        NOW,
    )
    assert len(rows) == 3 and c["undated"] == 1
    assert not unknown.raw_metadata["event"]["brief_eligible"]
    assert c["promotion"] == c["future"] == c["incomplete_title"] == c["stale"] == 1


def test_release_candidate_with_dotted_number_stays_out_of_brief():
    rows, _ = curate([post("OpenAI releases GPT-5.2-rc.1")], Memory(), NOW)
    event = rows[0].raw_metadata["event"]
    assert event["score"] <= 58
    assert not event["brief_eligible"]


def test_shared_writing_tips_are_not_a_software_release():
    item = post("论文被引超10万次！普林斯顿教授刘壮开源10年顶会写作心得", official=False)
    item.summary = "还在被写论文折磨的朋友，速速带上自家Agent来偷师！"
    rows, _ = curate([item], Memory(), NOW)
    event = rows[0].raw_metadata["event"]
    assert event["topic"] == "学习资源"
    assert not event["brief_eligible"]


def test_release_candidate_does_not_absorb_stable_release():
    rows, _ = curate(
        [post("OpenAI releases GPT-5.2-rc.1", "rc"), post("OpenAI releases GPT-5.2")],
        Memory(),
        NOW,
    )
    assert [row.raw_metadata["event"]["brief_eligible"] for row in rows] == [False, True]

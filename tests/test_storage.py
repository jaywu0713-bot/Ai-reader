"""Unit tests for SQLiteStorage idempotent upserts and health telemetry."""

from pathlib import Path

from ai_radar.models import CredibilityTier, RawItem, SourceCategory, SourceHealth
from ai_radar.processing import clean_items, deduplicate_items
from ai_radar.storage import SQLiteStorage


def test_sqlite_idempotent_upsert_and_stats(tmp_path: Path) -> None:
    db_path = tmp_path / "test.db"
    raw = [
        RawItem(
            source_id="openai-news",
            category=SourceCategory.COMPANY,
            credibility_tier=CredibilityTier.OFFICIAL,
            title="New OpenAI API Update",
            url="https://openai.com/news/update?utm_source=rss",
            summary="API pricing reduced by 50%.",
        )
    ]
    items = deduplicate_items(clean_items(raw))
    health = [
        SourceHealth(
            source_id="openai-news",
            category=SourceCategory.COMPANY,
            status="ok",
            items_fetched=1,
            duration_ms=120,
        )
    ]

    with SQLiteStorage(db_path) as store:
        ins1, upd1 = store.upsert_items(items)
        ins2, upd2 = store.upsert_items(items)
        store.record_health(health)

        stats = store.get_stats()
        recent = store.list_recent_items(category=SourceCategory.COMPANY, limit=10)

    assert (ins1, upd1) == (1, 0)
    assert (ins2, upd2) == (0, 1)
    assert stats["total_items"] == 1
    assert stats["by_category"] == {"company": 1}
    assert stats["health_runs"] == {"ok": 1}
    assert len(recent) == 1
    assert recent[0].canonical_url == "https://openai.com/news/update"


def test_unanalyzed_limit_is_per_selected_category(tmp_path: Path) -> None:
    items = clean_items(
        [
            RawItem(
                source_id="sample",
                category=category,
                credibility_tier=CredibilityTier.OFFICIAL,
                title=f"Event {i}",
                url=f"https://example.org/{i}",
            )
            for i, category in enumerate([SourceCategory.JOBS, SourceCategory.MEDIA])
        ]
    )
    with SQLiteStorage(tmp_path / "sources.db") as store:
        store.upsert_items(items)
        assert store.list_unanalyzed_items(limit=1, category=SourceCategory.JOBS) == items[:1]
        assert len(store.list_unanalyzed_items()) == 2


def test_greenhouse_relocation_refreshes_location_and_search(tmp_path: Path) -> None:
    from ai_radar.jobs import match_jobs

    row = RawItem(
        source_id="greenhouse-scaleai",
        category=SourceCategory.JOBS,
        credibility_tier=CredibilityTier.OFFICIAL,
        title="Software Engineering Intern",
        url="https://example.org/jobs/22",
        summary="Location: Los Angeles",
        raw_metadata={"location": "Los Angeles"},
    )
    with SQLiteStorage(tmp_path / "jobs.db") as store:
        store.upsert_items(clean_items([row]))
        assert match_jobs(store.list_recent_items())[0].eligible
        row.summary = "Location: London"
        row.raw_metadata = {"location": "London"}
        store.upsert_items(clean_items([row]))
        assert not match_jobs(store.list_recent_items())[0].eligible
        assert store.search_items("London")[0].summary == row.summary
        assert not store.search_items("Angeles")

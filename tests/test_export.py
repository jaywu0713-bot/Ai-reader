"""Unit test for static JSON export CLI."""

import json
from pathlib import Path

from ai_radar.analysis import MockLLMProvider, run_analysis_pipeline
from ai_radar.cli import main
from ai_radar.models import CredibilityTier, RawItem, SourceCategory, SourceHealth
from ai_radar.processing import clean_items
from ai_radar.storage import SQLiteStorage


def test_export_creates_valid_dashboard_json(tmp_path: Path) -> None:
    db_path = tmp_path / "radar.db"
    out_path = tmp_path / "radar.json"

    raw = [
        RawItem(
            source_id="openai-news",
            category=SourceCategory.COMPANY,
            credibility_tier=CredibilityTier.OFFICIAL,
            title="New OpenAI Agent Framework",
            url="https://openai.com/news/agent-framework",
            summary="Official agent framework release.",
        )
    ]
    with SQLiteStorage(db_path) as store:
        store.upsert_items(clean_items(raw))
        store.record_health(
            [
                SourceHealth(
                    source_id="openai-news",
                    category=SourceCategory.COMPANY,
                    status="ok",
                    items_fetched=1,
                    duration_ms=100,
                )
            ]
        )
        run_analysis_pipeline(store, MockLLMProvider(), limit=5)

    exit_code = main(["export", "--db", str(db_path), "--output", str(out_path)])
    assert exit_code == 0
    data = json.loads(out_path.read_text(encoding="utf-8"))
    assert data["stats"]["total_items"] == 1
    assert len(data["items"]) == 1
    assert data["items"][0]["analysis"]["importance_score"] == 7
    assert len(data["source_health"]) == 1


def test_full_snapshot_includes_older_job_and_all_citations(tmp_path: Path) -> None:
    import gzip
    from datetime import UTC, datetime, timedelta

    from ai_radar.analysis import generate_module_digests

    db = tmp_path / "daily.db"
    path = tmp_path / "latest.json"
    now = datetime.now(UTC)
    rows = clean_items(
        [
            RawItem(
                source_id="uci-urop" if i == 222 else "news",
                category=SourceCategory.JOBS if i == 222 else SourceCategory.MEDIA,
                credibility_tier=CredibilityTier.OFFICIAL,
                url=f"https://example.com/story/{i}",
                title=f"Event {i}",
                published_at=now - timedelta(minutes=i),
            )
            for i in range(223)
        ]
    )
    with SQLiteStorage(db) as store:
        store.upsert_items(rows)
        generate_module_digests(store, mock=True)
        run_analysis_pipeline(store, MockLLMProvider(), limit=21)
    args = ["export", "--db", str(db), "--output", str(path)]
    assert main(args) == 0
    payload = json.loads(path.read_text())
    by_id = {x["id"]: x for x in payload["items"]}
    assert payload["stats"]["total_items"] == len(by_id) == 223
    assert payload["stats"]["exported_items"] == len(by_id)
    assert sum(bool(x["analysis"]) for x in by_id.values()) == 21
    assert by_id[rows[-1].id]["job_match"]["kind"] == "resource"
    for digest in payload["module_digests"]:
        assert digest["citations"]
        assert all(c["item_id"] in by_id for c in digest["citations"])

    history = tmp_path / "history"
    assert main([*args, "--history-dir", str(history)]) == 0
    export = json.loads(path.read_text())
    daily = history / (export["generated_at"][:10] + ".json.gz")
    assert gzip.decompress(daily.read_bytes()) == path.read_bytes()
    assert main([*args, "--limit", "3"]) == 0
    sample = json.loads(path.read_text())
    assert len(sample["items"]) == sample["stats"]["exported_items"] == 3
    assert sample["stats"]["total_items"] == 223
    assert [i["analysis"] for i in sample["items"]] == [
        by_id[i["id"]]["analysis"] for i in sample["items"]
    ]


def test_empty_export_keeps_previous_snapshot(tmp_path: Path) -> None:
    output = tmp_path / "latest.json"
    output.write_text("previous")
    assert main(["export", "--db", str(tmp_path / "empty.db"), "--output", str(output)]) != 0
    assert output.read_text() == "previous"


def test_brief_from_snapshot_without_database(tmp_path: Path, capsys) -> None:
    from ai_radar.analysis import generate_module_digests

    db = tmp_path / "daily.db"
    path = tmp_path / "latest.json"
    with SQLiteStorage(db) as store:
        store.upsert_items(
            clean_items(
                [
                    RawItem(
                        source_id="public-research",
                        category=SourceCategory.RESEARCH,
                        credibility_tier=CredibilityTier.ACADEMIC,
                        url="https://example.com/public-research",
                        title="Research report",
                    )
                ]
            )
        )
        run_analysis_pipeline(store, MockLLMProvider())
    for with_digest in (False, True):
        if with_digest:
            with SQLiteStorage(db) as store:
                generate_module_digests(store, mock=True)
        assert main(["export", "--db", str(db), "--output", str(path)]) == 0
        data = json.loads(path.read_text())
        data["generated_at"] = "2026-01-01T23:00:00+00:00"
        path.write_text(json.dumps(data))
        capsys.readouterr()
        assert main(["brief", "--snapshot", str(path), "--mock", "--dry-run"]) == 0
        output = capsys.readouterr().out
        assert "https://example.com/public-research" not in output
        assert "🟢 低" in output
        assert "2026-01-01 UTC" in output


def test_sample_cannot_replace_history(tmp_path: Path) -> None:
    db = tmp_path / "snapshot.db"
    with SQLiteStorage(db) as store:
        store.upsert_items(
            clean_items(
                [
                    RawItem(
                        source_id="public-research",
                        category=SourceCategory.RESEARCH,
                        credibility_tier=CredibilityTier.ACADEMIC,
                        url="https://example.com/public-research",
                        title="Research report",
                    )
                ]
            )
        )
    output = tmp_path / "latest.json"
    history = tmp_path / "history"
    assert (
        main(
            [
                "export",
                "--db",
                str(db),
                "--output",
                str(output),
                "--limit",
                "1",
                "--history-dir",
                str(history),
            ]
        )
        == 1
    )
    assert not history.exists() and not output.exists()


def test_public_exports_reject_personal_sources_before_writing(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    output = Path("web/public/data/radar.json")
    output.parent.mkdir(parents=True)
    output.write_text("last good edition")
    for source in ("gmail-job-alerts", "browser-bookmark"):
        with SQLiteStorage(tmp_path / f"{source}.db") as store:
            db = store.db_path
            store.upsert_items(
                clean_items(
                    [
                        RawItem(
                            source_id=source,
                            category=SourceCategory.JOBS,
                            credibility_tier=CredibilityTier.COMMUNITY,
                            title="Private entry",
                            url="https://example.org/entry",
                        )
                    ]
                )
            )
        assert main(["export", "--db", str(db), "--output", str(output)]) == 1
        assert (
            main(["export", "--db", str(db), "--output", "test.json", "--history-dir", "history"])
            == 1
        )
        assert not Path("history").exists()
        assert not Path("test.json").exists()
        assert output.read_text() == "last good edition"

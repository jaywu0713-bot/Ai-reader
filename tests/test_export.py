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

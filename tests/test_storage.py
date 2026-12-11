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

"""Unit tests for per-module daily AI digests and module-based Telegram briefs."""

from pathlib import Path

from ai_radar.analysis import generate_module_digests
from ai_radar.models import CredibilityTier, RawItem, SourceCategory
from ai_radar.notifications import format_module_brief
from ai_radar.processing import clean_items
from ai_radar.storage import SQLiteStorage


def test_generate_module_digests_and_format_brief(tmp_path: Path) -> None:
    db_path = tmp_path / "digest.db"
    raw = [
        RawItem(
            source_id="openai-news",
            category=SourceCategory.COMPANY,
            credibility_tier=CredibilityTier.OFFICIAL,
            title="OpenAI Launches New Agent Runtime",
            url="https://openai.com/news/agent-runtime",
            summary="New agent runtime reduces latency.",
        ),
        RawItem(
            source_id="arxiv-cs-ai",
            category=SourceCategory.RESEARCH,
            credibility_tier=CredibilityTier.ACADEMIC,
            title="Efficient Reasoning in Small Language Models",
            url="https://arxiv.org/abs/2612.12345",
            summary="Distillation improves reasoning accuracy.",
        ),
    ]

    with SQLiteStorage(db_path) as store:
        store.upsert_items(clean_items(raw))
        digests = generate_module_digests(store, max_items_per_module=5, mock=True)
        loaded = store.list_latest_module_digests()

    assert len(digests) == 2
    assert len(loaded) == 2
    by_cat = {d.category: d for d in loaded}
    assert by_cat[SourceCategory.COMPANY].citations[0].url == "https://openai.com/news/agent-runtime"

    messages = format_module_brief(loaded, health_summary={"ok": 27, "skipped": 3, "error": 0})
    assert len(messages) == 1
    assert "【公司动态】" in messages[0]
    assert "【学术研究】" in messages[0]
    assert "https://openai.com/news/agent-runtime" in messages[0]

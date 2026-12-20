import pytest

from ai_radar import cli
from ai_radar.storage import SQLiteStorage


def test_analysis_status_distinguishes_missing_provider_from_skipped(tmp_path, monkeypatch):
    db = tmp_path / "daily.db"
    with SQLiteStorage(db) as store:
        assert store.analysis_status() == "not_run"

    def unavailable(**kwargs):
        raise RuntimeError("no provider")

    monkeypatch.setattr(cli, "get_llm_provider", unavailable)
    with pytest.raises(RuntimeError, match="no provider"):
        cli.main(["analyze", "--db", str(db)])
    with SQLiteStorage(db) as store:
        assert store.analysis_status() == "failed"
    cli.main(["analyze", "--db", str(db), "--limit", "0"])
    with SQLiteStorage(db) as store:
        assert store.analysis_status() == "disabled"


def test_retry_rejected_facts_only():
    from ai_radar.analysis import MockLLMProvider
    from ai_radar.analysis.pipeline import _analyze_batch
    from ai_radar.models import RawItem
    from ai_radar.processing import clean_items

    items = clean_items(
        [
            RawItem(
                title=title,
                url=f"https://example.org/{i}",
                category="company",
                source_id="openai-news",
                credibility_tier="official",
                summary="Available via API.",
            )
            for i, title in enumerate(["OpenAI releases GPT-5", "Anthropic releases Claude"])
        ]
    )
    for item in items:
        item.raw_metadata["event"] = {}
    calls = []

    class Corrected(MockLLMProvider):
        def analyze_batch(self, batch):
            calls.append([i.id for i in batch])
            drafts = super().analyze_batch(batch)
            if len(calls) == 1:
                drafts[0] = drafts[0].model_copy(update={"summary_zh": "未经证实的 97456%"})
            return drafts

    assert len(_analyze_batch(items, Corrected(), 1)) == 2
    assert calls == [[i.id for i in items], [items[0].id]]

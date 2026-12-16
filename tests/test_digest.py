"""Unit tests for scannable per-module digests, image/screenshot URLs, and sendPhoto cards."""

from datetime import UTC, datetime, timedelta
from pathlib import Path

import httpx
import pytest

import ai_radar.analysis.digest as digest
from ai_radar.analysis import generate_module_digests
from ai_radar.models import CredibilityTier, RawItem, SourceCategory
from ai_radar.notifications import (
    format_module_cards,
    format_news_bulletin_messages,
    generate_news_bulletin,
    send_telegram_cards,
)
from ai_radar.processing import clean_items
from ai_radar.storage import SQLiteStorage


def test_generate_scannable_digests_and_telegram_cards(tmp_path: Path) -> None:
    db_path = tmp_path / "digest.db"
    raw = [
        RawItem(
            source_id="openai-news",
            category=SourceCategory.COMPANY,
            credibility_tier=CredibilityTier.OFFICIAL,
            title="OpenAI Launches New Agent Runtime",
            url="https://openai.com/news/agent-runtime",
            summary="New agent runtime reduces latency.",
            image_url="https://openai.com/og.png",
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
    by_cat = {d.category: d for d in loaded}
    assert by_cat[SourceCategory.COMPANY].dynamic_summary
    assert by_cat[SourceCategory.COMPANY].student_relevance
    assert by_cat[SourceCategory.COMPANY].deep_analysis
    assert by_cat[SourceCategory.COMPANY].citations[0].image_url == "https://openai.com/og.png"
    assert "image.thum.io" in (by_cat[SourceCategory.RESEARCH].citations[0].image_url or "")

    cards = format_module_cards(loaded)
    assert len(cards) == 2
    assert "学生关联" in cards[0][1]
    assert "深度解析" in cards[0][1]

    called_endpoints: list[str] = []

    def handler(req: httpx.Request) -> httpx.Response:
        called_endpoints.append(str(req.url))
        if "sendPhoto" in str(req.url):
            return httpx.Response(400, json={"ok": False})  # trigger graceful fallback
        return httpx.Response(200, json={"ok": True})

    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        sent = send_telegram_cards(cards, bot_token="123:abc", chat_id="999", client=client)

    assert sent == 2
    assert any("sendPhoto" in u for u in called_endpoints)
    assert any("sendMessage" in u for u in called_endpoints)

    bulletin = generate_news_bulletin(loaded, mock=True)
    bulletin_msgs = format_news_bulletin_messages(bulletin, loaded)
    assert len(bulletin_msgs) == 1
    assert "AI Radar 每日新闻速递" in bulletin_msgs[0]
    assert "https://openai.com/news/agent-runtime" in bulletin_msgs[0]


def test_digest_excludes_outdated_items(tmp_path: Path) -> None:
    db_path = tmp_path / "fresh.db"
    now = datetime.now(UTC)
    raw = [
        RawItem(
            source_id="openai-news",
            category=SourceCategory.COMPANY,
            credibility_tier=CredibilityTier.OFFICIAL,
            title="Ancient News From 45 Days Ago",
            url="https://openai.com/news/old",
            published_at=now - timedelta(days=45),
            summary="Old announcement.",
        ),
        RawItem(
            source_id="openai-news",
            category=SourceCategory.COMPANY,
            credibility_tier=CredibilityTier.OFFICIAL,
            title="Fresh News From Today",
            url="https://openai.com/news/new",
            published_at=now - timedelta(hours=3),
            summary="New announcement.",
        ),
    ]
    with SQLiteStorage(db_path) as store:
        store.upsert_items(clean_items(raw))
        digests = generate_module_digests(store, max_items_per_module=5, mock=True)

    assert len(digests) == 1
    cited_urls = [c.url for c in digests[0].citations]
    assert "https://openai.com/news/new" in cited_urls
    assert "https://openai.com/news/old" not in cited_urls


def test_digests_isolate_failures_and_never_invent_citations(
    tmp_path: Path, monkeypatch, caplog
) -> None:
    raw = [
        RawItem(
            source_id=category.value,
            category=category,
            credibility_tier=CredibilityTier.COMMUNITY,
            title=f"News for {category}",
            url=f"https://example.org/{category}",
        )
        for category in [SourceCategory.COMPANY, SourceCategory.MEDIA, SourceCategory.RESEARCH]
    ]
    original = digest._generate_draft

    def partial(provider, category, items):
        if category == SourceCategory.COMPANY:
            raise RuntimeError("private provider payload")
        draft = original(provider, category, items)
        if category == SourceCategory.MEDIA:
            draft.cited_item_ids = ["unknown"]
        else:
            draft.cited_item_ids *= 2
        return draft

    monkeypatch.setattr(digest, "_generate_draft", partial)
    with SQLiteStorage(tmp_path / "digest.db") as store:
        store.upsert_items(clean_items(raw))
        results = generate_module_digests(store, mock=True)
        assert [r.category for r in results] == [SourceCategory.RESEARCH]
        assert len(results[0].citations) == 1
        assert len(store.list_latest_module_digests()) == 1
    assert "private provider payload" not in caplog.text
    assert "company" in caplog.text
    assert "media" in caplog.text

    with SQLiteStorage(tmp_path / "empty.db") as store:
        store.upsert_items(clean_items(raw[:2]))
        with pytest.raises(RuntimeError, match="0/2"):
            generate_module_digests(store, mock=True)
        assert store.list_latest_module_digests() == []

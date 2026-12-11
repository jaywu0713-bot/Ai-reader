"""Unit tests for Telegram daily brief formatting, chunking, and HTTPX delivery."""

import httpx
import pytest

from ai_radar.models import AnalyzedItem, CredibilityTier, SourceCategory
from ai_radar.notifications import format_daily_brief, send_telegram_messages


def _analyzed(idx: int, title: str = "Model Update") -> AnalyzedItem:
    return AnalyzedItem(
        item_id=f"id-{idx}",
        title=title,
        category=SourceCategory.COMPANY,
        credibility_tier=CredibilityTier.OFFICIAL,
        source_label="official · openai-news",
        original_url=f"https://example.com/news/{idx}",
        what_happened="发布了新版本 <script>alert(1)</script>。",
        why_important="推理成本降低 50%。",
        relevance_to_me="适合构建个人 AI Agent 项目。",
        action_advice="建议阅读官方文档。",
        importance_score=9,
        personal_relevance_score=8,
        model_used="mock-v1",
    )


def test_format_daily_brief_escapes_html_and_splits_over_4096() -> None:
    items = [_analyzed(i, title=f"Item {i} <tag> & detail " + ("x" * 600)) for i in range(10)]
    messages = format_daily_brief(items, health_summary={"ok": 27, "skipped": 3, "error": 0})
    assert len(messages) >= 2
    assert all(len(m) <= 4096 for m in messages)
    assert "&lt;script&gt;" in messages[0]


def test_send_telegram_messages_with_mock_transport() -> None:
    captured: list[dict[str, object]] = []

    def handler(req: httpx.Request) -> httpx.Response:
        captured.append({"url": str(req.url), "body": req.read().decode("utf-8")})
        return httpx.Response(200, json={"ok": True})

    transport = httpx.MockTransport(handler)
    with httpx.Client(transport=transport) as client:
        sent = send_telegram_messages(
            ["<b>Hello</b>"],
            bot_token="123:abc",
            chat_id="999",
            client=client,
        )

    assert sent == 1
    assert "api.telegram.org/bot123:abc/sendMessage" in str(captured[0]["url"])


def test_send_telegram_requires_credentials(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("TELEGRAM_BOT_TOKEN", raising=False)
    monkeypatch.delenv("TELEGRAM_CHAT_ID", raising=False)
    with pytest.raises(ValueError, match="TELEGRAM_BOT_TOKEN"):
        send_telegram_messages(["hello"])

"""Unit tests for Telegram daily brief formatting, chunking, and HTTPX delivery."""

import re
from html import unescape

import httpx
import pytest

from ai_radar.models import AnalyzedItem, CredibilityTier, SourceCategory
from ai_radar.notifications import build_attention_brief, format_daily_brief, send_telegram_messages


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


def _event(i, score=72, **fields):
    return {
        "title": f"模型 {i} 更新",
        "summary": "工具调用支持并行执行。",
        "original_url": f"https://example.org/news/{i}?x=y&a=b",
        "published_at": "2026-12-17T16:00:00Z",
        "event": {
            "id": f"e{i}",
            "status": "new",
            "score": score,
            "brief_eligible": True,
            "topic": "能力与工具",
            "evidence": "官方公告",
            **fields,
        },
    }


def _edition(*items):
    return {
        "generated_at": "2026-12-18T02:00:00Z",
        "items": items,
        "module_digests": [{"headline": "不应进入 Telegram"}],
    }


def test_no_repeats_unknown_dates_stale_future_or_unsafe_links():
    msg = build_attention_brief(
        _edition(
            _event(1, 100, status="repeat"),
            _event(2, 99, status="undated"),
            _event(3, 99, status="resource"),
            _event(4, 99, brief_eligible=False),
            {**_event(5, 96), "published_at": None},
            {**_event(6, 90), "published_at": "2026-12-16T02:00:00Z"},
            {**_event(7, 90), "published_at": "2026-12-19T02:00:00Z"},
            {**_event(8, 90), "original_url": "javascript:alert(1)"},
            _event(9, 95, status="update", delta=""),
            _event(10, 69),
        )
    )
    assert "今日阅读价值：🟢 低" in msg and "可以跳过" in msg
    assert msg.count("href=") == 1 and "🌐" in msg and "01｜" not in msg
    assert "不应进入 Telegram" not in msg
    assert "旧快照" in build_attention_brief(_edition({"title": "昨日旧闻"}))


def test_quality_not_volume_controls_grade_and_count():
    normal = build_attention_brief(_edition(*[_event(i) for i in range(50)]))
    assert "🟠 中" in normal and normal.count("｜") == 3
    high = build_attention_brief(_edition(_event(0, 85)))
    assert "🔴 高" in high and high.count("｜") == 1
    mixed = _edition(*[_event(i) for i in range(20)], *[_event(i + 20, 90) for i in range(4)])
    four = build_attention_brief(mixed)
    assert four.count("｜") == 4 and "模型 20" in four and "模型 0 " not in four
    assert build_attention_brief(mixed, limit=2).count("｜") == 2
    five = build_attention_brief(_edition(*[_event(i, 95) for i in range(6)]), limit=100)
    assert five.count("｜") == 5
    assert "不应进入 Telegram" not in five


def test_update_uses_only_new_facts_and_deduplicates_multilingual_reprints():
    first = {**_event(1), "title": "Model released"}
    second = {
        **_event(2, 92, id="e1", status="update", delta="价格降至 $2。"),
        "summary": "昨日发布。",
    }
    msg = build_attention_brief(_edition(first, second, {**second, "title": "转载"}))
    assert "进展" in msg and "价格降至 $2" in msg and "昨日发布" not in msg
    assert msg.count("｜") == 1 and "news/2?x=y&amp;a=b" in msg
    assert "Model released" not in msg


def test_single_brief_has_bounded_visible_length_and_escaped_html():
    rows = [
        {**_event(i, 90), "title": f"工具 <xyz> & {i} " + "长" * 100, "summary": "测试" * 1000}
        for i in range(8)
    ]
    msg = build_attention_brief(_edition(*rows))
    assert "<xyz>" not in msg and "&lt;xyz&gt; &amp;" in msg
    assert len(unescape(re.sub(r"<[^>]*>", "", msg))) <= 320
    assert len(msg) <= 4096 and msg.endswith("</a>")


def test_brief_rejects_unsupported_figures_and_generic_advice():
    item = _event(1, 94, evidence="厂商自测")
    item["analysis"] = {
        "headline_zh": "GPT-27 提速",
        "summary_zh": "推理速度翻了 10 倍。",
        "what_happened": "重塑行业格局。",
        "why_important": "建立坚实的竞争壁垒。",
        "action_advice": "建议学习提升竞争力。",
    }
    msg = build_attention_brief(_edition(item))
    assert "厂商自测" in msg and "工具调用" in msg
    assert all(x not in msg for x in ("GPT-27", "10 倍", "格局", "竞争", "今日建议"))


def test_suggest_at_most_once_for_upcoming_undergraduate_deadline():
    rows = [
        {
            **_event(i, 90, evidence="招聘平台", topic="实习"),
            "category": "jobs",
            "title": f"AI Intern {i}",
            "job_match": {
                "company": "Acme",
                "location": "Irvine",
                "focus": {
                    "education": "bachelor",
                    "deadline": "2026-12-19",
                    "restrictions": "Other criteria",
                },
            },
        }
        for i in range(2)
    ]
    msg = build_attention_brief(_edition(*rows))
    assert msg.count("今日建议") == 1 and "12/19" in msg and "另有资格限制" in msg
    rows[0]["job_match"]["focus"]["deadline"] = "2027-02-01"
    assert "今日建议" not in build_attention_brief(_edition(rows[0]))


def test_dedup_uses_display_headline_and_canonical_link():
    first = {**_event(1, 95), "analysis": {"headline_zh": "工具支持并行执行"}}
    mirror = {**_event(2), "title": "刚刚！工具支持并行执行。"}
    tracked = {**_event(3), "original_url": first["original_url"] + "&utm_source=x"}
    msg = build_attention_brief(_edition(first, mirror, tracked, _event(4)))
    assert msg.count("｜") == 2 and "news/1?" in msg and "news/4?" in msg


def test_limited_preview_survives_translation_and_long_summary():
    row = {
        **_event(1),
        "title": "Realtime model launches in limited preview",
        "summary": "模型支持实时对话。",
        "analysis": {"headline_zh": "实时模型发布", "summary_zh": "支持实时对话" * 20},
    }
    msg = build_attention_brief(_edition(row))
    assert "官方公告 · 仅限小范围预览" in msg and "实时模型发布" in msg


def test_long_title_ends_at_complete_preview_clause():
    title = "Thinking Machines launches its real-time AI model in limited preview"
    row = {**_event(1), "title": title + ", about seven months after first showing it"}
    assert title + "</a>" in build_attention_brief(_edition(row))

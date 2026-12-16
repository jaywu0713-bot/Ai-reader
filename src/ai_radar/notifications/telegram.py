"""Telegram Bot daily brief formatter and sender using HTTPX."""

import os
from datetime import UTC, date, datetime
from html import escape

import httpx

from ai_radar.analysis.digest import CATEGORY_ZH_NAMES
from ai_radar.models import AnalyzedItem, ModuleDigest

TELEGRAM_MAX_LEN = 4096


def _format_item_block(idx: int, item: AnalyzedItem) -> str:
    title = escape(item.title)
    source = escape(item.source_label)
    url = escape(item.original_url, quote=True)
    what = escape(item.what_happened)
    why = escape(item.why_important)
    advice = escape(item.action_advice)

    return (
        f"<b>{idx}. {title}</b>\n"
        f"<i>[{source}]</i> | 重要度 {item.importance_score}/10 · "
        f"相关性 {item.personal_relevance_score}/10\n"
        f"• <b>发生了什么</b>：{what}\n"
        f"• <b>为什么重要</b>：{why}\n"
        f"• <b>行动建议</b>：{advice}\n"
        f'• <a href="{url}">原始链接</a>'
    )


def format_daily_brief(
    analyses: list[AnalyzedItem],
    health_summary: dict[str, int] | None = None,
    max_items: int = 8,
    edition: date | None = None,
) -> list[str]:
    """Format top analyzed items into Telegram HTML messages within the 4096-char limit."""
    date_str = (edition or datetime.now(UTC)).strftime("%Y-%m-%d")
    header = f"<b>AI Radar 每日简报 ({date_str} UTC)</b>"

    if not analyses:
        return [f"{header}\n\n今日暂无已完成 AI 解析的新条目。"]

    blocks = [_format_item_block(idx, item) for idx, item in enumerate(analyses[:max_items], 1)]

    if health_summary:
        ok = health_summary.get("ok", 0)
        err = health_summary.get("error", 0)
        skip = health_summary.get("skipped", 0)
        blocks.append(f"<i>信源状态：ok={ok}, skipped={skip}, error={err}</i>")

    messages: list[str] = []
    current = header

    for block in blocks:
        candidate = f"{current}\n\n{block}"
        if len(candidate) <= TELEGRAM_MAX_LEN:
            current = candidate
        else:
            if current:
                messages.append(current)
            # If a single block exceeds limit, truncate safely
            current = block[:TELEGRAM_MAX_LEN]

    if current:
        messages.append(current)

    return messages


def _format_module_block(digest: ModuleDigest) -> str:
    cat_name = CATEGORY_ZH_NAMES.get(digest.category, digest.category.value)
    headline = escape(digest.headline)
    dyn = escape(digest.dynamic_summary or digest.short_essay)
    imp = escape(digest.impact_summary)
    adv = escape(digest.action_advice)
    stu = escape(digest.student_relevance)
    deep = escape(digest.deep_analysis)

    parts = [f"<b>【{cat_name}】{headline}</b>"]
    if dyn:
        parts.append(f"• <b>动态</b>：{dyn}")
    if imp:
        parts.append(f"• <b>影响</b>：{imp}")
    if adv:
        parts.append(f"• <b>建议</b>：{adv}")
    if stu:
        parts.append(f"• <b>学生关联</b>：{stu[:120]}")
    if deep:
        parts.append(f"• <b>深度解析</b>：{deep[:200]}{'...' if len(deep) > 200 else ''}")

    if digest.citations:
        links = "\n".join(
            f'  {idx}. <a href="{escape(c.url, quote=True)}">{escape(c.title[:50])}</a>'
            for idx, c in enumerate(digest.citations[:3], 1)
        )
        parts.append(f"<b>🔗 对应原文</b>：\n{links}")

    return "\n".join(parts)


def format_module_cards(
    digests: list[ModuleDigest],
) -> list[tuple[str | None, str]]:
    """Return (photo_url, caption_html) pairs for per-module Telegram photo cards."""
    cards: list[tuple[str | None, str]] = []
    for digest in digests:
        photo_url = next((c.image_url for c in digest.citations if c.image_url), None)
        caption = _format_module_block(digest)
        if len(caption) > 1000:
            # Trim deep_analysis cleanly if caption approaches Telegram's 1024-char photo limit
            caption = caption[:997] + "..."
        cards.append((photo_url, caption))
    return cards


def send_telegram_cards(
    cards: list[tuple[str | None, str]],
    bot_token: str | None = None,
    chat_id: str | None = None,
    client: httpx.Client | None = None,
) -> int:
    """Send per-module photo cards via sendPhoto, falling back to sendMessage if needed."""
    token = bot_token or os.getenv("TELEGRAM_BOT_TOKEN")
    target_chat = chat_id or os.getenv("TELEGRAM_CHAT_ID")
    if not token or not target_chat:
        raise ValueError("TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID must be set (or pass --dry-run).")

    photo_endpoint = f"https://api.telegram.org/bot{token}/sendPhoto"
    msg_endpoint = f"https://api.telegram.org/bot{token}/sendMessage"

    def _send_all(active_client: httpx.Client) -> int:
        sent = 0
        for photo_url, caption in cards:
            if photo_url:
                resp = active_client.post(
                    photo_endpoint,
                    json={
                        "chat_id": target_chat,
                        "photo": photo_url,
                        "caption": caption,
                        "parse_mode": "HTML",
                    },
                )
                if resp.status_code < 400:
                    sent += 1
                    continue
            fallback = active_client.post(
                msg_endpoint,
                json={
                    "chat_id": target_chat,
                    "text": caption,
                    "parse_mode": "HTML",
                    "disable_web_page_preview": False,
                },
            )
            fallback.raise_for_status()
            sent += 1
        return sent

    if client is not None:
        return _send_all(client)

    with httpx.Client(timeout=20.0) as managed_client:
        return _send_all(managed_client)


def format_module_brief(
    digests: list[ModuleDigest],
    health_summary: dict[str, int] | None = None,
) -> list[str]:
    """Format per-module AI short-essay digests into Telegram HTML messages."""
    date_str = datetime.now(UTC).strftime("%Y-%m-%d")
    header = f"<b>AI Radar 每日板块短篇简报 ({date_str} UTC)</b>"

    if not digests:
        return [f"{header}\n\n今日暂无模块短篇解析。"]

    blocks = [_format_module_block(d) for d in digests]
    if health_summary:
        ok = health_summary.get("ok", 0)
        err = health_summary.get("error", 0)
        skip = health_summary.get("skipped", 0)
        blocks.append(f"<i>信源状态：ok={ok}, skipped={skip}, error={err}</i>")

    messages: list[str] = []
    current = header
    for block in blocks:
        candidate = f"{current}\n\n{block}"
        if len(candidate) <= TELEGRAM_MAX_LEN:
            current = candidate
        else:
            if current:
                messages.append(current)
            current = block[:TELEGRAM_MAX_LEN]
    if current:
        messages.append(current)
    return messages


def send_telegram_messages(
    messages: list[str],
    bot_token: str | None = None,
    chat_id: str | None = None,
    client: httpx.Client | None = None,
) -> int:
    """Send formatted HTML messages via Telegram Bot API."""
    token = bot_token or os.getenv("TELEGRAM_BOT_TOKEN")
    target_chat = chat_id or os.getenv("TELEGRAM_CHAT_ID")
    if not token or not target_chat:
        raise ValueError("TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID must be set (or pass --dry-run).")

    endpoint = f"https://api.telegram.org/bot{token}/sendMessage"

    def _post_all(active_client: httpx.Client) -> int:
        sent = 0
        for text in messages:
            resp = active_client.post(
                endpoint,
                json={
                    "chat_id": target_chat,
                    "text": text,
                    "parse_mode": "HTML",
                    "disable_web_page_preview": True,
                },
            )
            resp.raise_for_status()
            sent += 1
        return sent

    if client is not None:
        return _post_all(client)

    with httpx.Client(timeout=15.0) as managed_client:
        return _post_all(managed_client)

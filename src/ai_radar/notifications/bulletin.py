"""Render one short, source-linked attention brief, independent of module digests."""

import re
from datetime import UTC, date, datetime, timedelta
from html import escape, unescape
from typing import Any
from zoneinfo import ZoneInfo

from ai_radar.models import ModuleDigest
from ai_radar.processing.cleaner import normalize_url
from ai_radar.processing.edition import valid_url
from ai_radar.processing.signals import FAMILY_RE

WEB_URL = "https://ai-reader.jaywu0713.workers.dev/"
MIN_SCORE = 70
MAJOR_SCORE = 85
VISIBLE_BUDGET = 320
_NOISE = re.compile(
    r"全栈进化|重塑行业格局|大厂密集发力|竞争壁垒|提升竞争力|多线并进|赋能|"
    r"意义重大|有助于学习|值得关注|点击购买|限时抢购|https?://|www\.|信息不足|未知$|迎来新变量",
    re.I,
)
_NUMBERS = re.compile(r"[$¥€]?\d+(?:[.,]\d+)*(?:%|万|亿|[kmb]\b)?", re.I)


def _plain(value: str | None) -> str:
    return " ".join(unescape(value or "").split())


def _eligible(row: dict, edition: datetime) -> bool:
    event = row.get("event") or {}
    if (
        event.get("brief_eligible") is not True
        or event.get("status") not in {"new", "update"}
        or not event.get("id")
        or event.get("score", 0) < MIN_SCORE
        or not _plain(row.get("title"))
        or not valid_url(row.get("original_url") or "")
        or len(escape(row["original_url"])) > 1800
        or (event["status"] == "update" and not _plain(event.get("delta")))
    ):
        return False
    try:
        deadline = ((row.get("job_match") or {}).get("focus") or {}).get("deadline")
        if (
            deadline
            and date.fromisoformat(deadline)
            < edition.astimezone(ZoneInfo("America/Los_Angeles")).date()
        ):
            return False
        published = datetime.fromisoformat(row.get("published_at") or "")
        return timedelta() <= edition - published <= timedelta(hours=36)
    except (TypeError, ValueError):
        return False


def _grounded(text: str, source: str) -> bool:
    """Reject obvious unsupported figures/model names in reused analysis."""
    return (
        not _NOISE.search(text)
        and set(_NUMBERS.findall(text.casefold())) <= set(_NUMBERS.findall(source.casefold()))
        and all(not p.search(text) or p.search(source) for p in FAMILY_RE.values())
    )


def _excerpt(text: str, limit: int) -> str:
    if len(text) <= limit:
        return text
    # Prefer a whole sentence or clause. Never cut inside a figure.
    prefix = text[: limit - 1]
    clauses = list(re.finditer(r"[。！？；]|[.!?;](?=\s)", prefix))
    if clauses and clauses[-1].end() >= limit // 2:
        return prefix[: clauses[-1].end()]
    if re.match(r"[A-Za-z0-9]", text[limit - 1]):
        shortened = re.sub(r"[$¥€]?[A-Za-z0-9_.-]+$", "", prefix)
        if shortened:
            prefix = shortened
    return re.sub(r"[$¥€]?\d[\d.,]*$", "", prefix).rstrip() + "…"


def _content(row: dict) -> tuple[str, str, str, dict]:
    event = row["event"]
    ai = row.get("analysis") or {}
    if ai.get("model_used", "").lower().startswith("mock"):
        ai = {}
    title = re.sub(r"^刚刚[，,！! ]*", "", _plain(row["title"]))
    summary = re.sub(r"^arXiv:.+?Abstract:\s*", "", _plain(row.get("summary")))
    source = f"{title} {summary}"
    update = event["status"] == "update"
    headline = _plain(ai.get("headline_zh"))
    if not update and headline and _grounded(headline, source):
        title = headline
    return title, summary, source, ai


def _block(row: dict, number: int, compact: bool) -> str:
    event = row["event"]
    update = event["status"] == "update"
    title, summary, source, ai = _content(row)
    fact = _plain(event.get("delta")) if update else ""
    if not update:
        for key in ("summary_zh", "what_happened"):
            candidate = _plain(ai.get(key))
            if candidate and candidate != title and _grounded(candidate, source):
                fact = candidate
                break
        if not fact and not summary.startswith(title[:24]) and not _NOISE.search(summary):
            first = re.split(r"(?<=[。！？])|(?<=[.!?])\s", summary, maxsplit=1)[0]
            if len(first) <= 58 or re.search(r"[一-鿿]", first):
                fact = first
    if not fact and summary.startswith("##"):
        first = re.split(r" [-*] ", summary, maxsplit=2)
        if len(first) > 1 and not _NOISE.search(first[1]):
            fact = first[1]
    evidence = event.get("evidence") or "来源待核实"
    parts = [evidence]
    if row.get("category") == "jobs":
        match = row.get("job_match") or {}
        focus = match.get("focus") or {}
        if match.get("company") and match["company"] not in title:
            title = match["company"] + " · " + title
        if focus.get("education") == "bachelor":
            parts.append("接受本科生")
        if focus.get("restrictions"):
            parts.append("另有资格限制")
        if match.get("location"):
            parts.append(match["location"])
    elif fact and fact != title:
        parts.append(fact)
    limited = not update and "limited preview" in _plain(row["title"]).casefold()
    if limited:
        parts.insert(1, "仅限小范围预览，公开可用性待核实")
    detail = " · ".join(parts)
    budget = 32 if compact else 64
    if row.get("category") != "jobs":
        for key in ("relevance_to_me", "why_important"):
            impact = re.sub(r"^【[^】]+】", "", _plain(ai.get(key)))
            if (
                6 <= len(impact) <= budget - 24
                and impact not in source
                and impact not in detail
                and _grounded(impact, source)
                and not re.search("建议|请|尝试|值得|关注", impact)
            ):
                suffix = " · 推断 " + impact
                if len(detail) + len(suffix) <= budget or not (update or limited):
                    detail = _excerpt(detail, budget - len(suffix)) + suffix
                    break
    detail = _excerpt(detail, budget)
    if len(parts) == 1 and detail == evidence:
        detail += " · 具体影响待核实"
    if update:
        title = "进展 · " + title
    url = escape(row["original_url"], quote=True)
    # When all we have is a title, keep the space for the actual claim.
    title_budget = (50 if compact else 80) if len(parts) == 1 else (30 if compact else 42)
    if title.isascii() and not compact:
        title_budget = 84
    if len(title) > title_budget:
        boundary = title.rfind(", ", title_budget // 2, title_budget)
        if boundary >= 0:
            title = title[:boundary]
    label = escape(_excerpt(title, title_budget))
    return f'<b>{number:02d}｜</b><a href="{url}">{label}</a>\n{escape(detail)}'


def _lead(row: dict) -> str:
    event = row["event"]
    if event.get("evidence") == "厂商自测":
        return "首条为厂商自测，实际效果仍待独立验证。"
    if event.get("evidence") in {"社区观点", "未经证实"}:
        return "首条是待核实的线索，不能当作已确认事实。"
    title = row["title"]
    if re.search(r"Apple Silicon|\bMLX\b|\bM4\b", title, re.I):
        return "涉及 Apple 芯片，可能影响 M4 本地部署。"
    if re.search(r"\bAgent(?:s|ic)?\b|智能体", title, re.I):
        if re.search(r"handoff|routing|交接|路由", title, re.I):
            return "涉及 Agent 在不同模型间分配任务的方法。"
        if re.search(r"\bMCP\b|tool (?:use|calling)|工具调用", title, re.I):
            return "涉及 Agent 与外部工具的连接方式。"
    if re.search(r"\bAPI\b", title, re.I) and event.get("topic") == "价格与额度":
        return "API 费用或限额变化可能影响 Agent 连续调用。"
    if not row.get("analysis") and not row.get("summary") and not event.get("delta"):
        return "目前只有标题，详细条件待核实。"
    return {
        "价格与额度": "计费或额度有调整，可能影响项目预算。",
        "模型发布": "新版本可能影响项目选型，先看实际变化。",
        "能力与工具": "新进展涉及开发工具或 Agent 工作流。",
        "评测": "新增评测可用于选型，结论受测试条件限制。",
        "开源部署": "涉及开源或部署，硬件适配需单独核实。",
        "限制与故障": "新限制或故障可能影响现有工作流。",
        "预告": "有新计划披露，实际开放情况仍待确认。",
        "研究": "新研究给出了可进一步验证的技术线索。",
        "学习资源": "有可用于个人项目的新学习资源。",
        "实习": "新增本地实习机会，申请条件见原帖。",
    }.get(event.get("topic"), "本期只列有来源可查的新增信息。")


def _suggestion(rows: list[dict], edition: datetime) -> str:
    today = edition.astimezone(ZoneInfo("America/Los_Angeles")).date()
    for i, row in enumerate(rows, 1):
        focus = (row.get("job_match") or {}).get("focus") or {}
        if not focus.get("deadline") or focus.get("education") != "bachelor":
            continue
        try:
            deadline = date.fromisoformat(focus["deadline"])
        except ValueError:
            continue
        if 0 <= (deadline - today).days <= 3:
            return f"🎯 今日建议：第 {i:02d} 条申请 {deadline:%m/%d} 截止，先核对资格与时区。"
    return ""


def _fits(message: str) -> bool:
    visible = unescape(re.sub("<[^>]*>", "", message))
    return len(visible) <= VISIBLE_BUDGET and len(message) <= 4096


def build_attention_brief(payload: dict[str, Any], limit: int = 5) -> str:
    """Choose at most three items, extending to five only for major events."""
    edition = datetime.fromisoformat(payload["generated_at"]).astimezone(UTC)
    header = f"<b>📰 AI Radar | {edition:%Y-%m-%d} UTC</b>"
    footer = f'🌐 <a href="{WEB_URL}">查看网页版完整新闻与深度分析</a>'
    rows = payload.get("items", [])
    candidates = sorted(
        (row for row in rows if _eligible(row, edition)),
        key=lambda row: (-row["event"]["score"], not row.get("analysis")),
    )
    picks: list[dict] = []
    seen: set[str] = set()
    for row in candidates:
        event = row["event"]
        if len(picks) >= min(5, limit) or (len(picks) >= 3 and event["score"] < MAJOR_SCORE):
            break
        title, _, _, _ = _content(row)
        keys = {
            "id:" + event["id"],
            "url:" + normalize_url(row["original_url"], keep_fragment=True),
            "title:" + _plain(row["title"]).casefold(),
            "title:" + title.casefold().rstrip("。.!！"),
        }
        if seen.isdisjoint(keys):
            seen.update(keys)
            picks.append(row)

    def render(full_count: int, advice: bool) -> str:
        top = picks[0]["event"]
        grade = "🔴 高" if top["score"] >= MAJOR_SCORE else "🟠 中"
        lead = _lead(picks[0])
        lines = [f"{header}\n今日阅读价值：{grade}\n{lead}"]
        lines.extend(_block(row, i, i > full_count) for i, row in enumerate(picks, 1))
        suggestion = _suggestion(picks, edition) if advice else ""
        if suggestion:
            lines.append(suggestion)
        return "\n\n".join([*lines, footer])

    while picks:
        # Preserve context and numbers in the highest-priority item first.
        for full_count in range(len(picks), -1, -1):
            result = render(full_count, advice=True)
            if _fits(result):
                return result
        result = render(0, advice=False)
        if _fits(result):
            return result
        picks.pop()

    reason = "未发现值得打断你的新进展，今天可以跳过。"
    if rows and not any(r.get("event") for r in rows):
        reason = "旧快照缺少增量记录，未推送无法核实的新消息。"
    elif not rows and any(s.get("status") == "error" for s in payload.get("source_health", [])):
        reason = "本期采集不完整，无法判断是否有重要进展。"
    return f"{header}\n今日阅读价值：🟢 低\n{reason}\n\n{footer}"


# Compatibility wrappers for callers with only module digests. The scheduled
# brief uses the event snapshot instead and never calls another model.
def generate_news_bulletin(
    digests: list[ModuleDigest],
    provider: object | None = None,
    mock: bool = False,
    edition: date | None = None,
) -> str:
    return "仅有栏目汇总，缺少可验证的事件增量。" if digests else "今日暂无可核实的新增消息。"


def format_news_bulletin_messages(
    bulletin_text: str,
    digests: list[ModuleDigest],
    web_url: str = WEB_URL,
    edition: date | None = None,
) -> list[str]:
    stamp = edition or datetime.now(UTC).date()
    parts = [f"<b>📰 AI Radar 每日新闻速递 | {stamp} UTC</b>", escape(_excerpt(bulletin_text, 140))]
    citation = next((c for d in digests for c in d.citations if valid_url(c.url)), None)
    if citation and len(citation.url) <= 500:
        parts.append(f'<a href="{escape(citation.url)}">栏目参考原文</a>')
    if web_url == WEB_URL or valid_url(web_url):
        parts.append(f'🌐 <a href="{escape(web_url)}">查看网页版完整新闻与深度分析</a>')
    return ["\n\n".join(parts)]

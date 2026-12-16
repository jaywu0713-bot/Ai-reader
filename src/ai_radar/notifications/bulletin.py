"""News-report style daily executive bulletin synthesizer for Telegram."""

from datetime import UTC, date, datetime
from html import escape

from google.genai import errors as genai_errors

from ai_radar.analysis.digest import CATEGORY_ZH_NAMES
from ai_radar.analysis.provider import GeminiProvider, LLMProvider, get_llm_provider
from ai_radar.models import ModuleDigest

BULLETIN_SYSTEM_PROMPT = """你是 AI Radar 的科技新闻主笔。请根据提供的 7 大板块今日简报，
撰写一篇**新闻报道口吻**的每日 AI 汇总报道（450–700 字）。

写作规范：
1. **新闻报道口吻与排版**：
   - 开头用 1 段精炼【导语】，点出今天全球 AI 领域最核心的 1-2 条主线；
   - 正文分为 3-4 个小节（可用小标题如【大厂与产品】【开源与学术】
     【社区与工具】【学生与职业机会】），
     把各板块动态有机串联成连贯的新闻报道，交代前因后果与行业影响，以及对 UCI/本科生群体的实际意义；
   - 语言客观、干练、有新闻质感，保留关键英文产品与技术术语。
2. **严守真实性红线**：只能依据提供的板块内容写作，绝不编造不存在的新闻、数据或链接。
3. 直接输出纯文本报道正文（不要输出 HTML 或 Markdown 链接，链接将由系统在文末统一附加）。
"""


def _build_bulletin_prompt(digests: list[ModuleDigest]) -> str:
    blocks = []
    for d in digests:
        label = CATEGORY_ZH_NAMES.get(d.category, d.category.value)
        blocks.append(
            f"【{label}】{d.headline}\n"
            f"动态：{d.dynamic_summary}\n"
            f"影响：{d.impact_summary}\n"
            f"建议：{d.action_advice}\n"
            f"学生关联：{d.student_relevance}\n"
            f"深度解析：{d.deep_analysis or d.short_essay}"
        )
    return "请将以下今日各板块简报汇总为一篇新闻报道体每日总述：\n\n" + "\n\n".join(blocks)


def generate_news_bulletin(
    digests: list[ModuleDigest],
    provider: LLMProvider | None = None,
    mock: bool = False,
    edition: date | None = None,
) -> str:
    """Synthesize per-module digests into one 450-700 char news-report style bulletin."""
    if not digests:
        return "今日暂无可供汇总的板块新闻。"

    active_provider = provider or get_llm_provider(mock=mock)
    if isinstance(active_provider, GeminiProvider):
        prompt = f"{BULLETIN_SYSTEM_PROMPT}\n\n{_build_bulletin_prompt(digests)}"
        models_to_try = [
            active_provider.model_name,
            *[m for m in active_provider.fallback_models if m != active_provider.model_name],
        ]
        last_exc: Exception | None = None
        for model in models_to_try:
            try:
                resp = active_provider._client.models.generate_content(
                    model=model,
                    contents=prompt,
                )
                text = (resp.text or "").strip()
                if text:
                    return text
            except genai_errors.ServerError as exc:
                last_exc = exc
                continue
        if last_exc is not None:
            raise last_exc

    # Deterministic offline news-report fallback
    date_cn = (edition or datetime.now(UTC)).strftime("%Y年%m月%d日")
    by_cat = {d.category.value: d for d in digests}
    lead_items = [d.headline for d in digests[:2]]
    sections = [
        f"【导语】{date_cn} AI 领域多线并进，今日焦点集中在「{'」与「'.join(lead_items)}」。",
        "",
    ]
    for d in digests:
        label = CATEGORY_ZH_NAMES.get(d.category, d.category.value)
        sections.append(
            f"【{label}】{d.dynamic_summary or d.headline} {d.impact_summary} {d.student_relevance}"
        )
    if "jobs" in by_cat:
        sections.append(f"\n【行动提示】{by_cat['jobs'].action_advice}")
    return "\n".join(sections)


def format_news_bulletin_messages(
    bulletin_text: str,
    digests: list[ModuleDigest],
    web_url: str = "https://ai-reader.jaywu0713.workers.dev/",
    edition: date | None = None,
) -> list[str]:
    """Wrap the news-report bulletin with verified links into Telegram HTML message(s)."""
    date_cn = (edition or datetime.now(UTC)).strftime("%Y-%m-%d")
    header = f"<b>📰 AI Radar 每日新闻速递 ({date_cn} UTC)</b>"
    body = escape(bulletin_text.strip())

    link_lines = []
    for d in digests:
        if not d.citations:
            continue
        top = d.citations[0]
        label = CATEGORY_ZH_NAMES.get(d.category, d.category.value)
        link_lines.append(
            f'• [{escape(label)}] <a href="{escape(top.url, quote=True)}">'
            f"{escape(top.title[:58])}</a>"
        )

    footer_parts = []
    if link_lines:
        footer_parts.append("<b>🔗 今日重点原文</b>：\n" + "\n".join(link_lines))
    footer_parts.append(
        f'🌐 <a href="{escape(web_url, quote=True)}">打开网页版查看图文深度解析与 AI 问答</a>'
    )

    full_msg = f"{header}\n\n{body}\n\n" + "\n\n".join(footer_parts)
    if len(full_msg) <= 4096:
        return [full_msg]

    # Split cleanly between body and footer if ever > 4096 chars
    return [f"{header}\n\n{body}"[:4096], "\n\n".join(footer_parts)[:4096]]

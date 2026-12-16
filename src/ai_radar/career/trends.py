"""Deterministic weekly trend & skill-gap analysis from stored AI Radar items."""

import re
from collections import Counter
from datetime import UTC, datetime

from pydantic import BaseModel, Field

from ai_radar.models import AnalyzedItem, ProcessedItem, SourceCategory

DEFAULT_KNOWN_SKILLS = {"python", "java", "react", "typescript", "git"}

TRACKED_SKILLS = [
    "python",
    "typescript",
    "react",
    "java",
    "sql",
    "agent",
    "mcp",
    "rag",
    "llm",
    "docker",
    "kubernetes",
    "pytorch",
    "tensorflow",
    "api",
    "git",
]


class SkillDemandSummary(BaseModel):
    """Frequency breakdown of tracked skills across stored items."""

    known_skill_counts: dict[str, int] = Field(default_factory=dict)
    gap_skill_counts: dict[str, int] = Field(default_factory=dict)
    category_counts: dict[str, int] = Field(default_factory=dict)


def analyze_skill_demand(
    items: list[ProcessedItem],
    known_skills: set[str] | None = None,
) -> SkillDemandSummary:
    """Count skill mentions across items and separate known vs gap skills."""
    known = {
        s.lower() for s in (known_skills if known_skills is not None else DEFAULT_KNOWN_SKILLS)
    }
    known_counts: Counter[str] = Counter()
    gap_counts: Counter[str] = Counter()
    cat_counts: Counter[str] = Counter()

    for item in items:
        cat_counts[item.category.value] += 1
        text = f"{item.title} {item.summary}".lower()
        for skill in TRACKED_SKILLS:
            if re.search(rf"(?<![a-z0-9_]){skill}(?![a-z0-9_])", text):
                if skill in known:
                    known_counts[skill] += 1
                else:
                    gap_counts[skill] += 1

    return SkillDemandSummary(
        known_skill_counts=dict(known_counts.most_common()),
        gap_skill_counts=dict(gap_counts.most_common()),
        category_counts=dict(cat_counts.most_common()),
    )


def generate_weekly_report(
    items: list[ProcessedItem],
    analyses: list[AnalyzedItem],
    known_skills: set[str] | None = None,
) -> str:
    """Generate a data-grounded Markdown weekly career & learning report."""
    dates = sorted({i.collected_at.date() for i in items})
    date_str = (
        f"{dates[0]} 至 {dates[-1]} · {len(dates)} 天有记录"
        if dates
        else str(datetime.now(UTC).date())
    )
    demand = analyze_skill_demand(items, known_skills=known_skills)
    job_count = demand.category_counts.get(SourceCategory.JOBS.value, 0)

    lines = [
        f"# AI Radar 每周趋势与职业发展建议 ({date_str} UTC)",
        "",
        f"基于本地已采集的 **{len(items)}** 条真实数据（含 **{job_count}** 条岗位/科研机会）"
        f"与 **{len(analyses)}** 条 AI 解析记录生成。",
        "",
        "## 1. 你的已有基础技能在近期情报中的热度",
    ]

    if demand.known_skill_counts:
        for skill, cnt in demand.known_skill_counts.items():
            lines.append(f"- `{skill}`：提及 **{cnt}** 次")
    else:
        lines.append("- 本批样本中暂未直接匹配到基础技能关键词。")

    lines.extend(["", "## 2. 高频技术热点与建议补齐的技能缺口"])
    top_gaps = list(demand.gap_skill_counts.items())[:5]
    if top_gaps:
        for skill, cnt in top_gaps:
            lines.append(f"- `{skill}`：提及 **{cnt}** 次")
        focus_skills = ", ".join(f"`{s}`" for s, _ in top_gaps[:2])
        lines.extend(
            [
                "",
                f"**本周学习行动建议**："
                f"建议优先围绕 {focus_skills} 做一个可放进 GitHub 作品集的小项目"
                f"（例如为 AI Radar 增加对应的实战工具或自动化脚本）。",
            ]
        )
    else:
        lines.append("- 本批样本中暂无明显缺口技能统计。")

    lines.extend(["", "## 3. 本周高价值情报回顾（附原始出处）"])
    if analyses:
        for idx, a in enumerate(analyses[:5], 1):
            lines.append(
                f"{idx}. **[{a.importance_score}/10]** [{a.title}]({a.original_url}) "
                f"— `{a.source_label}`"
            )
    elif items:
        for item in sorted(items, key=lambda i: i.collected_at, reverse=True)[:5]:
            lines.append(f"- {item.collected_at.date()} [{item.title}]({item.canonical_url})")
    else:
        lines.append("- 暂无可引用的记录。")

    return "\n".join(lines) + "\n"

"""Unit tests for Phase 8 skill demand analysis and weekly career report."""

from ai_radar.career import analyze_skill_demand, generate_weekly_report
from ai_radar.models import AnalyzedItem, CredibilityTier, RawItem, SourceCategory
from ai_radar.processing import clean_items


def test_analyze_skill_demand_separates_known_and_gap_skills() -> None:
    raw = [
        RawItem(
            source_id="github-ai-repos",
            category=SourceCategory.OPENSOURCE,
            credibility_tier=CredibilityTier.AGGREGATOR,
            title="Python AI Agent with MCP and RAG",
            url="https://github.com/example/agent",
            summary="Uses Python, SQL, and Docker.",
        ),
        RawItem(
            source_id="greenhouse-acme",
            category=SourceCategory.JOBS,
            credibility_tier=CredibilityTier.OFFICIAL,
            title="ML Intern (RAG & Kubernetes)",
            url="https://boards.greenhouse.io/acme/1",
            summary="Python required, SQL preferred.",
        ),
    ]
    summary = analyze_skill_demand(clean_items(raw), known_skills={"python", "react"})
    assert summary.known_skill_counts["python"] == 2
    assert summary.gap_skill_counts["rag"] == 2
    assert summary.gap_skill_counts["sql"] == 2
    assert summary.gap_skill_counts["mcp"] == 1


def test_generate_weekly_report_includes_grounded_sections() -> None:
    raw = [
        RawItem(
            source_id="openai-news",
            category=SourceCategory.COMPANY,
            credibility_tier=CredibilityTier.OFFICIAL,
            title="OpenAI Agent SDK in Python",
            url="https://openai.com/news/sdk",
            summary="Supports MCP and RAG.",
        )
    ]
    items = clean_items(raw)
    analyses = [
        AnalyzedItem(
            item_id=items[0].id,
            title=items[0].title,
            category=SourceCategory.COMPANY,
            credibility_tier=CredibilityTier.OFFICIAL,
            source_label="official · openai-news",
            original_url=items[0].canonical_url,
            what_happened="发布 Python Agent SDK。",
            why_important="简化 Agent 开发。",
            relevance_to_me="适合本科生练手。",
            action_advice="建议试用。",
            importance_score=9,
            personal_relevance_score=9,
            model_used="mock-v1",
        )
    ]
    md = generate_weekly_report(items, analyses)
    assert "# AI Radar 每周趋势与职业发展建议" in md
    assert "https://openai.com/news/sdk" in md
    assert "`python`" in md

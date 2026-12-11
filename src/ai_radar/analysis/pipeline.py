"""Batch analysis pipeline connecting storage, prefilter, and LLMProvider."""

from pathlib import Path

from ai_radar.analysis.prefilter import DEFAULT_KEYWORDS_PATH, load_keyword_rules, prefilter_items
from ai_radar.analysis.provider import LLMProvider
from ai_radar.models import AnalyzedItem, ProcessedItem
from ai_radar.storage.base import StorageBackend


def run_analysis_pipeline(
    storage: StorageBackend,
    provider: LLMProvider,
    limit: int = 20,
    batch_size: int = 5,
    keywords_path: Path = DEFAULT_KEYWORDS_PATH,
) -> list[AnalyzedItem]:
    """Fetch unanalyzed items, prefilter, batch-analyze via LLM, and persist results."""
    candidates = storage.list_unanalyzed_items(limit=limit * 2)
    if not candidates:
        return []

    rules = load_keyword_rules(keywords_path)
    filtered = prefilter_items(candidates, rules)[:limit]
    if not filtered:
        return []

    by_id: dict[str, ProcessedItem] = {item.id: item for item in filtered}
    analyzed: list[AnalyzedItem] = []

    for idx in range(0, len(filtered), batch_size):
        batch = filtered[idx : idx + batch_size]
        try:
            drafts = provider.analyze_batch(batch)
        except Exception:
            if not analyzed:
                raise
            break
        batch_analyzed: list[AnalyzedItem] = []
        for draft in drafts:
            source_item = by_id.get(draft.item_id)
            if source_item is None:
                continue  # ignore hallucinated IDs
            batch_analyzed.append(
                AnalyzedItem(
                    item_id=source_item.id,
                    title=source_item.title,
                    category=source_item.category,
                    credibility_tier=source_item.credibility_tier,
                    source_label=f"{source_item.credibility_tier.value} · {source_item.source_id}",
                    original_url=source_item.canonical_url,
                    headline_zh=draft.headline_zh,
                    event_type=draft.event_type,
                    topic=draft.topic,
                    entities=draft.entities,
                    summary_zh=draft.summary_zh,
                    what_happened=draft.what_happened,
                    why_important=draft.why_important,
                    relevance_to_me=draft.relevance_to_me,
                    action_advice=draft.action_advice,
                    subtext_and_context=draft.subtext_and_context,
                    key_terms=draft.key_terms,
                    credibility_stars=draft.credibility_stars,
                    credibility_reason=draft.credibility_reason,
                    student_relevance_level=draft.student_relevance_level,
                    student_relevance_reason=draft.student_relevance_reason,
                    importance_score=draft.importance_score,
                    personal_relevance_score=draft.personal_relevance_score,
                    tags=draft.tags,
                    model_used=provider.model_name,
                )
            )
        storage.upsert_analyses(batch_analyzed)
        analyzed.extend(batch_analyzed)

    return analyzed

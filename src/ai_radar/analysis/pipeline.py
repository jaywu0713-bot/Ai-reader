"""Batch analysis pipeline connecting storage, prefilter, and LLMProvider."""

import logging
import re
from collections import Counter, defaultdict
from itertools import islice, zip_longest
from pathlib import Path

from ai_radar.analysis.prefilter import DEFAULT_KEYWORDS_PATH, load_keyword_rules, prefilter_items
from ai_radar.analysis.provider import LLMProvider, provider_error_label
from ai_radar.models import AnalyzedItem, ProcessedItem, SourceCategory
from ai_radar.processing.signals import signature
from ai_radar.storage.base import StorageBackend

logger = logging.getLogger(__name__)


def _select_items(storage: StorageBackend, limit: int, keywords_path: Path) -> list[ProcessedItem]:
    edition = storage.edition_items()
    if edition is not None:
        eligible = []
        done = {a.item_id: a.analyzed_at for a in storage.list_top_analyses(limit=3000)}
        for item in edition:
            event = item.raw_metadata["event"]
            if event["status"] not in {"new", "update"} or event["score"] < 55:
                continue
            if item.id in done and done[item.id] >= item.collected_at:
                continue
            eligible.append(item)
        eligible.sort(key=lambda i: -i.raw_metadata["event"]["score"])
        return eligible[:limit]
    # A single fast-moving feed can exhaust a global "newest N" shortlist.
    candidates = [
        item
        for category in SourceCategory
        for item in storage.list_unanalyzed_items(limit=limit * 2, category=category)
    ]
    if not candidates:
        return []

    # The first occurrence of each category is its highest-scoring event.
    groups: dict[SourceCategory, list[ProcessedItem]] = defaultdict(list)
    for item in prefilter_items(candidates, load_keyword_rules(keywords_path)):
        groups[item.category].append(item)
    if not groups:
        logger.warning("All %d candidates filtered out; check keyword rules", len(candidates))

    rounds = zip_longest(*groups.values())
    return list(islice((item for row in rounds for item in row if item is not None), limit))


def grounded(draft, item: ProcessedItem) -> bool:
    source = (
        item.title + " " + item.summary + " " + item.raw_metadata["event"].get("previous_title", "")
    )
    output = " ".join(
        [
            draft.headline_zh,
            draft.summary_zh,
            draft.what_happened,
            draft.why_important,
            draft.relevance_to_me,
            draft.action_advice,
            draft.subtext_and_context,
            draft.student_relevance_reason,
            draft.credibility_reason,
            *draft.entities,
        ]
    )
    if re.search(
        r"https?://|重塑行业格局|全栈进化|竞争壁垒|大厂密集发力|提升竞争力|有助于学习", output
    ):
        return False
    numbers = r"[$¥€]?\d+(?:\.\d+)*(?:%|万|亿|[kmb]\b)?"
    return set(re.findall(numbers, output.lower())) <= set(
        re.findall(numbers, source.lower() + " m4")
    ) and set(signature(output).models) <= set(signature(source).models)


def _analyze_batch(
    batch: list[ProcessedItem], provider: LLMProvider, number: int
) -> list[AnalyzedItem]:
    accepted: list[AnalyzedItem] = []
    pending = {item.id: item for item in batch}
    # Only malformed/incomplete output gets one corrective request. The provider
    # handles transport retries, and a failed correction must not lose valid rows.
    for attempt in range(2):
        try:
            drafts = provider.analyze_batch(list(pending.values()))
        except Exception as exc:
            # SDK exceptions can include the full request or private response.
            logger.warning(
                "Analysis batch %d failed (%s); %d items deferred",
                number,
                provider_error_label(exc),
                len(pending),
            )
            break

        counts = Counter(d.item_id for d in drafts)
        for draft in drafts:
            if draft.item_id not in pending or counts[draft.item_id] != 1:
                continue
            item = pending[draft.item_id]
            if "event" in item.raw_metadata and not grounded(draft, item):
                logger.warning("Unsupported facts omitted for %s", item.id)
                continue
            del pending[draft.item_id]
            accepted.append(
                AnalyzedItem(
                    **draft.model_dump(),
                    title=item.title,
                    category=item.category,
                    credibility_tier=item.credibility_tier,
                    source_label=f"{item.credibility_tier.value} · {item.source_id}",
                    original_url=item.canonical_url,
                    model_used=provider.last_model_name or provider.model_name,
                )
            )
        if not pending:
            break
        logger.warning(
            "Analysis batch %d: %d missing, ambiguous or ungrounded results; %s",
            number,
            len(pending),
            "retrying only those items" if attempt == 0 else "leaving them unanalyzed",
        )
    return accepted


def run_analysis_pipeline(
    storage: StorageBackend,
    provider: LLMProvider,
    limit: int = 20,
    batch_size: int = 5,
    keywords_path: Path = DEFAULT_KEYWORDS_PATH,
) -> list[AnalyzedItem]:
    """Analyze eligible events, persisting successful batches independently."""
    if limit < 0 or batch_size <= 0:
        raise ValueError("limit must be non-negative and batch_size must be positive")
    selected = _select_items(storage, limit, keywords_path)
    analyzed: list[AnalyzedItem] = []
    for idx in range(0, len(selected), batch_size):
        batch = selected[idx : idx + batch_size]
        results = _analyze_batch(batch, provider, idx // batch_size + 1)
        if results:
            storage.upsert_analyses(results)
            analyzed.extend(results)

    if len(analyzed) < len(selected):
        message = (
            f"Analysis coverage: {len(analyzed)}/{len(selected)} selected events. "
            "Check provider availability, quota and structured-output validation."
        )
        logger.warning(message)
        if not analyzed:
            raise RuntimeError(message)
    return analyzed

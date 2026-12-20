"""Two-stage deduplication: exact URL/hash match + RapidFuzz similar-event merging."""

from datetime import UTC, datetime

from ai_radar.models import CredibilityTier, ProcessedItem, SourceCategory
from ai_radar.processing.signals import same_event, signature

_CREDIBILITY_PRIORITY: dict[CredibilityTier, int] = {
    CredibilityTier.OFFICIAL: 5,
    CredibilityTier.ACADEMIC: 4,
    CredibilityTier.MAINSTREAM_MEDIA: 3,
    CredibilityTier.COMMUNITY: 2,
    CredibilityTier.AGGREGATOR: 1,
    CredibilityTier.UNVERIFIED: 0,
}


def _merge_sources(target: ProcessedItem, incoming: ProcessedItem) -> None:
    existing_urls = {(ref.source_id, ref.url) for ref in target.related_sources}
    for ref in incoming.related_sources:
        if (ref.source_id, ref.url) not in existing_urls:
            target.related_sources.append(ref)
            existing_urls.add((ref.source_id, ref.url))
    if not target.summary and incoming.summary and target.source_id == incoming.source_id:
        target.summary = incoming.summary


def _sort_key(item: ProcessedItem) -> tuple[int, float]:
    rank = -_CREDIBILITY_PRIORITY.get(item.credibility_tier, 0)
    ts = (
        item.published_at.timestamp()
        if item.published_at is not None
        else datetime.max.replace(tzinfo=UTC).timestamp()
    )
    return (rank, ts)


def deduplicate_items(
    items: list[ProcessedItem],
    similarity_threshold: float = 85.0,
) -> list[ProcessedItem]:
    """Deduplicate items by canonical_url, content_hash, and RapidFuzz title similarity.

    Preserves all original sources and URLs in `related_sources`.
    """
    ordered = sorted(items, key=_sort_key)

    by_url: dict[str, ProcessedItem] = {}
    by_hash: dict[str, ProcessedItem] = {}
    unique_items: list[ProcessedItem] = []
    candidates = []

    for item in ordered:
        existing = by_url.get(item.canonical_url)
        # Different openings routinely share titles and locations at the same company.
        if existing is None and item.category != SourceCategory.JOBS:
            existing = by_hash.get(item.content_hash)
        if existing is not None:
            by_url[item.canonical_url] = existing
            _merge_sources(existing, item)
            continue

        matched_cluster: ProcessedItem | None = None
        if item.category != SourceCategory.JOBS:
            current = signature(item.title)
            for rep, other in candidates:
                if item.source_id == rep.source_id and (
                    item.source_id.endswith(("changelog", "release-notes"))
                    or item.source_id == "deepseek-news"
                    or item.canonical_url.startswith("https://huggingface.co/")
                ):
                    continue
                if same_event(current, other, similarity_threshold):
                    matched_cluster = rep
                    break
            if not matched_cluster:
                candidates.append((item, current))

        if matched_cluster is not None:
            by_url[item.canonical_url] = matched_cluster
            _merge_sources(matched_cluster, item)
            continue

        by_url[item.canonical_url] = item
        if item.category != SourceCategory.JOBS:
            by_hash[item.content_hash] = item
        unique_items.append(item)

    return unique_items

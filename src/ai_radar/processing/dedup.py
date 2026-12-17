"""Two-stage deduplication: exact URL/hash match + RapidFuzz similar-event merging."""

from datetime import UTC, datetime

from rapidfuzz import fuzz

from ai_radar.models import CredibilityTier, ProcessedItem, SourceCategory

_CREDIBILITY_PRIORITY: dict[CredibilityTier, int] = {
    CredibilityTier.OFFICIAL: 5,
    CredibilityTier.ACADEMIC: 4,
    CredibilityTier.MAINSTREAM_MEDIA: 3,
    CredibilityTier.COMMUNITY: 2,
    CredibilityTier.AGGREGATOR: 1,
    CredibilityTier.UNVERIFIED: 0,
}


def _merge_sources(target: ProcessedItem, incoming: ProcessedItem) -> None:
    existing_urls = {ref.url for ref in target.related_sources}
    for ref in incoming.related_sources:
        if ref.url not in existing_urls:
            target.related_sources.append(ref)
            existing_urls.add(ref.url)
    if not target.summary and incoming.summary:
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

    for item in ordered:
        existing = by_url.get(item.canonical_url)
        # Different openings routinely share titles and locations at the same company.
        if existing is None and item.category != SourceCategory.JOBS:
            existing = by_hash.get(item.content_hash)
        if existing is not None:
            _merge_sources(existing, item)
            continue

        # Similar version names often identify different releases.
        if (
            item.category == SourceCategory.JOBS
            or item.source_id == "deepseek-news"
            or item.canonical_url.startswith("https://huggingface.co/")
        ):
            by_url[item.canonical_url] = item
            unique_items.append(item)
            continue

        matched_cluster: ProcessedItem | None = None
        for rep in unique_items:
            if rep.category != item.category:
                continue
            score = fuzz.token_sort_ratio(item.title.lower(), rep.title.lower())
            if score >= similarity_threshold:
                matched_cluster = rep
                break

        if matched_cluster is not None:
            _merge_sources(matched_cluster, item)
            continue

        by_url[item.canonical_url] = item
        by_hash[item.content_hash] = item
        unique_items.append(item)

    return unique_items

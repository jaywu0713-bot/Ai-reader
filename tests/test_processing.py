"""Unit tests for URL normalization, hashing, and RapidFuzz deduplication."""

from datetime import UTC, datetime
from pathlib import Path

from ai_radar.models import CredibilityTier, RawItem, SourceCategory
from ai_radar.processing import clean_items, deduplicate_items, normalize_url
from ai_radar.storage import SQLiteStorage


def _raw(
    source_id: str,
    title: str,
    url: str,
    tier: CredibilityTier = CredibilityTier.MAINSTREAM_MEDIA,
    category: SourceCategory = SourceCategory.MEDIA,
    summary: str = "Summary text",
) -> RawItem:
    return RawItem(
        source_id=source_id,
        category=category,
        credibility_tier=tier,
        title=title,
        url=url,
        published_at=datetime(2026, 12, 10, 12, 0, tzinfo=UTC),
        summary=summary,
    )


def test_normalize_url_strips_tracking_and_sorts_params() -> None:
    url = "HTTPS://Example.com/news/post/?utm_source=hn&b=2&a=1&fbclid=xyz#section"
    assert normalize_url(url) == "https://example.com/news/post?a=1&b=2"


def test_exact_url_dedup_merges_sources() -> None:
    raw_items = [
        _raw(
            "techcrunch",
            "OpenAI Releases New Model",
            "https://example.com/post?utm_source=tc",
            tier=CredibilityTier.MAINSTREAM_MEDIA,
        ),
        _raw(
            "openai-news",
            "OpenAI Releases New Model",
            "https://example.com/post",
            tier=CredibilityTier.OFFICIAL,
        ),
    ]
    deduped = deduplicate_items(clean_items(raw_items))
    assert len(deduped) == 1
    assert deduped[0].source_id == "openai-news"  # higher credibility wins primary
    assert len(deduped[0].related_sources) == 2


def test_rapidfuzz_merges_similar_titles_preserving_all_urls() -> None:
    raw_items = [
        _raw(
            "techcrunch",
            "Anthropic launches Claude 4.5 Sonnet for developers",
            "https://techcrunch.com/claude-45",
        ),
        _raw(
            "arstechnica",
            "Anthropic launches Claude 4.5 Sonnet for developers!",
            "https://arstechnica.com/claude-45",
        ),
        _raw(
            "mit-tech",
            "Quantum computing breakthrough in error correction",
            "https://technologyreview.com/quantum",
        ),
    ]
    deduped = deduplicate_items(clean_items(raw_items), similarity_threshold=85.0)
    assert len(deduped) == 2
    claude_item = next(i for i in deduped if "Claude" in i.title)
    urls = {ref.url for ref in claude_item.related_sources}
    assert urls == {"https://techcrunch.com/claude-45", "https://arstechnica.com/claude-45"}


def test_jobs_merge_only_on_canonical_url_and_upsert_idempotently(tmp_path: Path) -> None:
    raw = [
        _raw("a", "Software Engineer Intern", "https://a.org/jobs/1", category=SourceCategory.JOBS),
        _raw("b", "Software Engineer Intern", "https://b.org/jobs/2", category=SourceCategory.JOBS),
        _raw(
            "a", "Software Engineer Intern II", "https://a.org/jobs/3", category=SourceCategory.JOBS
        ),
        _raw(
            "alerts",
            "Summer internship",
            "https://a.org/jobs/1?utm_source=alert",
            category=SourceCategory.JOBS,
        ),
    ]
    records = deduplicate_items(clean_items(raw))
    assert len({item.id for item in records}) == 3
    assert len(records[0].related_sources) == 2
    with SQLiteStorage(tmp_path / "jobs.db") as store:
        assert store.upsert_items(records) == (3, 0)
        assert store.upsert_items(records) == (0, 3)


def test_hash_match_registers_alternate_url_for_later_rewrites() -> None:
    rows = clean_items(
        [
            _raw("official", "GPT-5 launch", "https://a.org/post", CredibilityTier.OFFICIAL),
            _raw("press", "GPT-5 launch", "https://b.org/news"),
            _raw("feed", "A closer look at the announcement", "https://b.org/news?utm_source=rss"),
        ]
    )
    result = deduplicate_items(rows)
    assert len(result) == 1
    assert {ref.source_id for ref in result[0].related_sources} == {"official", "press", "feed"}

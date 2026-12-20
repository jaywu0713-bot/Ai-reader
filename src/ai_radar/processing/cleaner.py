"""URL normalization, text cleaning, and content hashing."""

import hashlib
import re
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse

from ai_radar.models import ProcessedItem, RawItem, SourceRef

_TRACKING_PARAMS = {
    "fbclid",
    "gclid",
    "mc_cid",
    "mc_eid",
    "ref",
    "ref_src",
    "si",
    "source",
}


def normalize_url(url: str, *, keep_fragment: bool = False) -> str:
    """Canonicalize URLs by stripping tracking params, fragments, and trailing slashes."""
    parsed = urlparse(url.strip())
    scheme = parsed.scheme.lower() or "https"
    netloc = parsed.netloc.lower()
    path = parsed.path.rstrip("/") or "/"

    filtered_params = [
        (k, v)
        for k, v in parse_qsl(parsed.query, keep_blank_values=False)
        if not k.lower().startswith("utm_") and k.lower() not in _TRACKING_PARAMS
    ]
    filtered_params.sort(key=lambda kv: (kv[0], kv[1]))
    query = urlencode(filtered_params)

    return urlunparse((scheme, netloc, path, "", query, parsed.fragment if keep_fragment else ""))


def clean_text(text: str, max_len: int = 1000) -> str:
    """Strip residual HTML tags, collapse whitespace, and bound length."""
    no_html = re.sub(r"<[^>]+>", " ", text or "")
    collapsed = " ".join(no_html.split())
    return collapsed[:max_len]


def compute_url_id(canonical_url: str) -> str:
    """Deterministic 16-char hex ID from canonical URL."""
    return hashlib.sha256(canonical_url.encode("utf-8")).hexdigest()[:16]


def compute_content_hash(title: str, summary: str) -> str:
    """Deterministic 24-char content fingerprint for exact duplicate detection."""
    normalized = f"{clean_text(title, 300).lower()}|{clean_text(summary, 200).lower()}"
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()[:24]


def clean_item(raw: RawItem) -> ProcessedItem:
    """Convert a RawItem into a normalized ProcessedItem."""
    changelogs = {
        "claude-release-notes",
        "openai-changelog",
        "grok-release-notes",
        "codex-changelog",
        "deepseek-news",
    }
    canonical = normalize_url(raw.url, keep_fragment=raw.source_id in changelogs)
    item_id = compute_url_id(canonical)
    title = clean_text(raw.title, max_len=300)
    summary = clean_text(raw.summary, max_len=1000)
    content_hash = compute_content_hash(title, summary)

    return ProcessedItem(
        id=item_id,
        canonical_url=canonical,
        content_hash=content_hash,
        cluster_id=item_id,
        source_id=raw.source_id,
        category=raw.category,
        credibility_tier=raw.credibility_tier,
        title=title,
        summary=summary,
        author=raw.author,
        image_url=raw.image_url,
        published_at=raw.published_at,
        collected_at=raw.collected_at,
        related_sources=[
            SourceRef(
                source_id=raw.source_id,
                url=raw.url,
                credibility_tier=raw.credibility_tier,
            )
        ],
        raw_metadata=raw.raw_metadata,
    )


def clean_items(raw_items: list[RawItem]) -> list[ProcessedItem]:
    """Clean a batch of RawItems."""
    cleaned = []
    for item in raw_items:
        try:
            parsed = urlparse(item.url)
            if parsed.scheme not in {"http", "https"} or not parsed.hostname or parsed.username:
                continue
            cleaned.append(clean_item(item))
        except ValueError:
            continue
    return cleaned

"""JSON API collector with clean per-platform adapters."""

from collections.abc import Callable
from datetime import UTC, datetime
from typing import Any

import httpx

from ai_radar.collectors.base import BaseCollector
from ai_radar.models import RawItem, SourceDefinition


def _parse_iso_datetime(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
        return dt if dt.tzinfo is not None else dt.replace(tzinfo=UTC)
    except ValueError:
        return None


_ENTRY_JOB_HINTS = (
    "intern",
    "new grad",
    "junior",
    "entry",
    "university",
    "student",
    "early career",
    "apprentice",
)
_LOCAL_JOB_HINTS = (
    "los angeles",
    "baldwin park",
    "el monte",
    "pasadena",
    "santa monica",
    "burbank",
    "glendale",
    "irvine",
    "orange county",
)
_SENIOR_JOB_HINTS = (
    "senior",
    "staff",
    "principal",
    "director",
    "vp",
    "head of",
    "account executive",
    "manager",
)


def _greenhouse_priority(job: dict[str, Any]) -> tuple[int, str]:
    title = (job.get("title") or "").lower()
    loc = ((job.get("location") or {}).get("name") or "").lower()
    text = f"{title} {loc}"
    score = 0
    if any(h in title for h in _ENTRY_JOB_HINTS):
        score += 50
    if any(h in text for h in _LOCAL_JOB_HINTS):
        score += 30
    if any(h in title for h in _SENIOR_JOB_HINTS):
        score -= 40
    return (-score, title)


def _adapt_greenhouse(
    source: SourceDefinition,
    collector: BaseCollector,
    client: httpx.Client,
    limit: int,
) -> list[RawItem]:
    data = collector.fetch(client, str(source.url)).json()
    jobs = sorted(data.get("jobs", []), key=_greenhouse_priority)
    items: list[RawItem] = []
    for job in jobs[:limit]:
        title = (job.get("title") or "").strip()
        url = (job.get("absolute_url") or "").strip()
        if not title or not url:
            continue
        location = (job.get("location") or {}).get("name", "")
        items.append(
            RawItem(
                source_id=source.id,
                category=source.category,
                credibility_tier=source.credibility_tier,
                title=title,
                url=url,
                published_at=_parse_iso_datetime(job.get("updated_at")),
                summary=f"Location: {location}" if location else "",
                raw_metadata={"location": location, "job_id": job.get("id")},
            )
        )
    return items


def _adapt_hackernews(
    source: SourceDefinition,
    collector: BaseCollector,
    client: httpx.Client,
    limit: int,
) -> list[RawItem]:
    story_ids = collector.fetch(client, str(source.url)).json()
    items: list[RawItem] = []
    for story_id in story_ids[:limit]:
        item_url = f"https://hacker-news.firebaseio.com/v0/item/{story_id}.json"
        story = collector.fetch(client, item_url).json() or {}
        title = (story.get("title") or "").strip()
        link = (story.get("url") or f"https://news.ycombinator.com/item?id={story_id}").strip()
        if not title:
            continue
        ts = story.get("time")
        published = datetime.fromtimestamp(ts, tz=UTC) if isinstance(ts, (int, float)) else None
        items.append(
            RawItem(
                source_id=source.id,
                category=source.category,
                credibility_tier=source.credibility_tier,
                title=title,
                url=link,
                published_at=published,
                summary=(
                    f"HN score: {story.get('score', 0)}, comments: {story.get('descendants', 0)}"
                ),
                author=story.get("by"),
                raw_metadata={"hn_id": story_id, "score": story.get("score", 0)},
            )
        )
    return items


def _adapt_devto(
    source: SourceDefinition,
    collector: BaseCollector,
    client: httpx.Client,
    limit: int,
) -> list[RawItem]:
    articles = collector.fetch(client, str(source.url)).json()
    items: list[RawItem] = []
    for art in articles[:limit]:
        title = (art.get("title") or "").strip()
        url = (art.get("url") or "").strip()
        if not title or not url:
            continue
        items.append(
            RawItem(
                source_id=source.id,
                category=source.category,
                credibility_tier=source.credibility_tier,
                title=title,
                url=url,
                published_at=_parse_iso_datetime(art.get("published_at")),
                summary=(art.get("description") or "").strip(),
                author=(art.get("user") or {}).get("name"),
                image_url=art.get("cover_image") or art.get("social_image"),
                raw_metadata={"reactions": art.get("positive_reactions_count", 0)},
            )
        )
    return items


def _adapt_github_search(
    source: SourceDefinition,
    collector: BaseCollector,
    client: httpx.Client,
    limit: int,
) -> list[RawItem]:
    data = collector.fetch(client, str(source.url)).json()
    items: list[RawItem] = []
    for repo in data.get("items", [])[:limit]:
        name = (repo.get("full_name") or "").strip()
        url = (repo.get("html_url") or "").strip()
        if not name or not url:
            continue
        stars = repo.get("stargazers_count", 0)
        desc = (repo.get("description") or "").strip()
        items.append(
            RawItem(
                source_id=source.id,
                category=source.category,
                credibility_tier=source.credibility_tier,
                title=f"{name} ({stars}★)",
                url=url,
                published_at=_parse_iso_datetime(repo.get("pushed_at")),
                summary=desc,
                author=(repo.get("owner") or {}).get("login"),
                image_url=(repo.get("owner") or {}).get("avatar_url"),
                raw_metadata={"stars": stars, "language": repo.get("language")},
            )
        )
    return items


def _adapt_hf_models(
    source: SourceDefinition,
    collector: BaseCollector,
    client: httpx.Client,
    limit: int,
) -> list[RawItem]:
    models = collector.fetch(client, str(source.url)).json()
    items: list[RawItem] = []
    for model in models[:limit]:
        model_id = (model.get("id") or "").strip()
        if not model_id:
            continue
        items.append(
            RawItem(
                source_id=source.id,
                category=source.category,
                credibility_tier=source.credibility_tier,
                title=model_id,
                url=f"https://huggingface.co/{model_id}",
                published_at=_parse_iso_datetime(model.get("createdAt")),
                summary=f"Pipeline: {model.get('pipeline_tag', 'unknown')}, "
                f"likes: {model.get('likes', 0)}, downloads: {model.get('downloads', 0)}",
                author=model_id.split("/")[0] if "/" in model_id else None,
                raw_metadata={"likes": model.get("likes", 0)},
            )
        )
    return items


def _adapt_hf_daily_papers(
    source: SourceDefinition,
    collector: BaseCollector,
    client: httpx.Client,
    limit: int,
) -> list[RawItem]:
    papers = collector.fetch(client, str(source.url)).json()
    items: list[RawItem] = []
    for entry in papers[:limit]:
        paper = entry.get("paper") or {}
        paper_id = (paper.get("id") or "").strip()
        title = (paper.get("title") or entry.get("title") or "").strip()
        if not paper_id or not title:
            continue
        items.append(
            RawItem(
                source_id=source.id,
                category=source.category,
                credibility_tier=source.credibility_tier,
                title=title,
                url=f"https://huggingface.co/papers/{paper_id}",
                published_at=_parse_iso_datetime(paper.get("publishedAt")),
                summary=(paper.get("summary") or "")[:1000],
                image_url=entry.get("thumbnail"),
                raw_metadata={"upvotes": paper.get("upvotes", 0), "arxiv_id": paper_id},
            )
        )
    return items


def _adapt_bluesky(
    source: SourceDefinition,
    collector: BaseCollector,
    client: httpx.Client,
    limit: int,
) -> list[RawItem]:
    data = collector.fetch(client, str(source.url)).json()
    items: list[RawItem] = []
    for entry in data.get("feed", [])[:limit]:
        post = entry.get("post") or {}
        record = post.get("record") or {}
        text = (record.get("text") or "").strip()
        uri = post.get("uri") or ""
        if not text or not uri:
            continue
        handle = (post.get("author") or {}).get("handle", "")
        rkey = uri.rsplit("/", 1)[-1]
        web_url = f"https://bsky.app/profile/{handle}/post/{rkey}" if handle else str(source.url)
        items.append(
            RawItem(
                source_id=source.id,
                category=source.category,
                credibility_tier=source.credibility_tier,
                title=text[:120],
                url=web_url,
                published_at=_parse_iso_datetime(record.get("createdAt")),
                summary=text[:1000],
                author=handle or None,
            )
        )
    return items


AdapterFn = Callable[[SourceDefinition, BaseCollector, httpx.Client, int], list[RawItem]]

_URL_ADAPTERS: list[tuple[str, AdapterFn]] = [
    ("boards-api.greenhouse.io", _adapt_greenhouse),
    ("hacker-news.firebaseio.com", _adapt_hackernews),
    ("dev.to/api", _adapt_devto),
    ("api.github.com/search/repositories", _adapt_github_search),
    ("huggingface.co/api/models", _adapt_hf_models),
    ("huggingface.co/api/daily_papers", _adapt_hf_daily_papers),
    ("public.api.bsky.app", _adapt_bluesky),
]


class APICollector(BaseCollector):
    """Collect normalized RawItems from official JSON APIs."""

    def collect(
        self,
        source: SourceDefinition,
        client: httpx.Client,
        limit: int = 20,
    ) -> list[RawItem]:
        if source.url is None:
            return []

        url_str = str(source.url)
        for pattern, adapter in _URL_ADAPTERS:
            if pattern in url_str:
                return adapter(source, self, client, limit)

        raise ValueError(f"No API adapter registered for source '{source.id}' ({url_str})")

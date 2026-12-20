"""JSON API collector with clean per-platform adapters."""

import html
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Any

import httpx

from ai_radar.collectors.base import BaseCollector
from ai_radar.collectors.openings import posting
from ai_radar.jobs.matcher import is_local_internship, load_job_profile
from ai_radar.models import RawItem, SourceDefinition


def _parse_iso_datetime(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
        return dt if dt.tzinfo is not None else dt.replace(tzinfo=UTC)
    except ValueError:
        return None


def _job_fields(job: dict[str, Any], platform: str):
    if platform == "ashby":
        if (
            not job.get("isListed", True)
            or (job.get("isRemote") and job.get("workplaceType") != "Hybrid")
            or job.get("workplaceType") == "Remote"
        ):
            return None
        locations = [
            job.get("location"),
            *(x.get("location") for x in job.get("secondaryLocations") or []),
        ]
        return (
            job.get("title"),
            "; ".join(filter(None, locations)),
            job.get("jobUrl"),
            _parse_iso_datetime(job.get("publishedAt")),
            job.get("descriptionHtml") or job.get("descriptionPlain", ""),
        )
    if platform == "lever":
        if job.get("workplaceType") == "remote":
            return None
        categories = job.get("categories") or {}
        location = "; ".join(categories.get("allLocations") or []) or categories.get("location")
        content = [job.get("description") or job.get("descriptionPlain", "")]
        for section in job.get("lists") or []:
            content.extend([section.get("text"), section.get("content")])
        return (
            job.get("text"),
            location,
            job.get("hostedUrl"),
            datetime.fromtimestamp(job["createdAt"] / 1000, UTC) if job.get("createdAt") else None,
            "\n".join(filter(None, content)),
        )
    return (
        job.get("title"),
        (job.get("location") or {}).get("name"),
        job.get("absolute_url"),
        _parse_iso_datetime(job.get("first_published")),
        html.unescape(job.get("content") or ""),
    )


def _adapt_jobs(
    source: SourceDefinition, collector: BaseCollector, client: httpx.Client, limit: int
) -> list[RawItem]:
    url = str(source.url)
    platform = (
        "ashby"
        if "api.ashbyhq.com/" in url
        else "lever"
        if "api.lever.co/" in url
        else "greenhouse"
    )
    if platform == "greenhouse":
        url = str(httpx.URL(url).copy_merge_params({"content": "true"}))
    data = collector.fetch(client, url).json()
    profile = load_job_profile()
    ranked = []
    for job in data if platform == "lever" else data.get("jobs", []):
        fields = _job_fields(job, platform)
        if not fields:
            continue
        title, location, link, published, content = fields
        if (
            not link
            or not link.startswith("https://")
            or not is_local_internship(title or "", location or "", profile)
        ):
            continue
        focus, item = posting(
            source,
            profile,
            title,
            location,
            link,
            published,
            content,
            source.name.split(" Jobs")[0],
            job.get("id"),
        )
        ranked.append((focus.priority, item))
    ranked.sort(key=lambda pair: -pair[0])
    return [item for _, item in ranked[:limit]]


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
                # A re-post on HN is not an original article publication.
                published_at=None if story.get("url") else published,
                summary=(
                    f"HN score: {story.get('score', 0)}, comments: {story.get('descendants', 0)}"
                ),
                author=story.get("by"),
                raw_metadata={
                    "hn_id": story_id,
                    "score": story.get("score", 0),
                    "submitted_at": ts,
                },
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
                title=name,
                url=url,
                published_at=_parse_iso_datetime(repo.get("created_at")),
                summary=desc,
                author=(repo.get("owner") or {}).get("login"),
                image_url=(repo.get("owner") or {}).get("avatar_url"),
                raw_metadata={"stars": stars, "language": repo.get("language")},
            )
        )
    return items


def _adapt_releases(
    source: SourceDefinition, collector: BaseCollector, client: httpx.Client, limit: int
) -> list[RawItem]:
    releases = collector.fetch(client, str(source.url)).json()
    project = source.name.removesuffix(" releases").removesuffix(" GitHub Releases")
    items = []
    for release in releases:
        if len(items) >= limit:
            break
        published = _parse_iso_datetime(release.get("published_at"))
        if not published or release.get("draft") or release.get("prerelease"):
            continue
        title = release.get("name") or release.get("tag_name")
        link = release.get("html_url")
        if not title or not link:
            continue
        items.append(
            RawItem(
                source_id=source.id,
                category=source.category,
                credibility_tier=source.credibility_tier,
                title=f"{project} {title}",
                url=link,
                published_at=published,
                summary=(release.get("body") or "")[:1000],
                raw_metadata={"tag": release.get("tag_name")},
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
    ("boards-api.greenhouse.io", _adapt_jobs),
    ("api.lever.co/v0/postings/", _adapt_jobs),
    ("api.ashbyhq.com/posting-api/", _adapt_jobs),
    ("hacker-news.firebaseio.com", _adapt_hackernews),
    ("dev.to/api", _adapt_devto),
    ("api.github.com/search/repositories", _adapt_github_search),
    ("api.github.com/repos/", _adapt_releases),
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

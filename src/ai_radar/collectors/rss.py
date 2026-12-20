"""RSS/Atom feed collector."""

import calendar
import re
from datetime import UTC, datetime, timedelta
from typing import Any
from urllib.parse import urljoin, urlsplit

import feedparser
import httpx

from ai_radar.collectors.base import BaseCollector
from ai_radar.models import RawItem, SourceDefinition


def _parse_entry_time(entry: Any) -> datetime | None:
    # Atom updated dates and RSS channel dates can change on every crawl.
    struct = entry.get("published_parsed")
    return datetime.fromtimestamp(calendar.timegm(struct), tz=UTC) if struct else None


def _clean_summary(raw_summary: str) -> str:
    text = re.sub(r"<[^>]+>", " ", raw_summary or "")
    return " ".join(text.split())[:1000]


def _developer_date(client: httpx.Client, link: str) -> datetime | None:
    # This feed omits pubDate. Read only the publisher's own JSON-LD, with no
    # redirects or retries. An article failure must not discard its neighbours.
    if urlsplit(link).netloc != "developers.googleblog.com" or not link.startswith("https://"):
        return None
    try:
        response = client.get(link, follow_redirects=False, timeout=4)
        if response.is_success and (
            date := re.search(r'"datePublished"\s*:\s*"([^"]+)"', response.text)
        ):
            value = datetime.fromisoformat(date[1])
            return value if value.tzinfo else value.replace(tzinfo=UTC)
    except (ValueError, httpx.HTTPError):
        pass
    return None


def _extract_feed_image(entry: Any) -> str | None:
    for key in ("media_thumbnail", "media_content"):
        media = entry.get(key)
        if isinstance(media, list) and media and isinstance(media[0], dict):
            url = media[0].get("url")
            if isinstance(url, str) and url.startswith(("http://", "https://")):
                return url
    for enc in entry.get("enclosures") or []:
        if isinstance(enc, dict) and str(enc.get("type", "")).startswith("image/"):
            url = enc.get("href") or enc.get("url")
            if isinstance(url, str) and url.startswith(("http://", "https://")):
                return url
    return None


class RSSCollector(BaseCollector):
    """Collect normalized RawItems from RSS/Atom feeds."""

    def collect(
        self,
        source: SourceDefinition,
        client: httpx.Client,
        limit: int = 20,
    ) -> list[RawItem]:
        if source.url is None:
            return []

        response = self.fetch(client, str(source.url))
        parsed = feedparser.parse(response.content)

        cutoff = datetime.now(UTC) - timedelta(days=30)
        items: list[RawItem] = []
        for entry in parsed.entries:
            if len(items) >= limit:
                break
            title = _clean_summary(entry.get("title") or "")
            link = (entry.get("link") or "").strip()
            if not title or not link:
                continue

            try:
                link = urljoin(str(response.url), link)
                address = urlsplit(link)
                if (
                    address.scheme not in ("http", "https")
                    or not address.hostname
                    or address.username
                ):
                    continue
            except ValueError:
                continue
            published_at = _parse_entry_time(entry)
            if source.id == "google-ai-dev-blog" and not published_at:
                published_at = _developer_date(client, link)
            if published_at is not None and (
                published_at < cutoff or published_at > datetime.now(UTC)
            ):
                continue

            summary = _clean_summary(entry.get("summary") or entry.get("description") or "")
            if entry.get("content"):
                content = _clean_summary(entry["content"][0].get("value", ""))
                if len(content) > len(summary):
                    summary = content
            if source.id == "ifanr":
                summary = summary.partition("#欢迎关注爱范儿")[0].strip()
            if source.id == "claude-release-notes" and summary:
                # The RSS title is identical for all entries on a given date.
                title = "Claude API · " + re.split(r"(?<=[.!?])\s+", summary, 1)[0]
            items.append(
                RawItem(
                    source_id=source.id,
                    category=source.category,
                    credibility_tier=source.credibility_tier,
                    title=title,
                    url=link,
                    published_at=published_at,
                    summary=summary,
                    author=entry.get("author"),
                    image_url=_extract_feed_image(entry),
                    raw_metadata={"feed_title": parsed.feed.get("title", "")},
                )
            )
        return items

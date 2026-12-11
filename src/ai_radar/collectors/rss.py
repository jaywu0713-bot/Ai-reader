"""RSS/Atom feed collector."""

import calendar
import re
from datetime import UTC, datetime, timedelta
from typing import Any

import feedparser
import httpx

from ai_radar.collectors.base import BaseCollector
from ai_radar.models import RawItem, SourceDefinition


def _parse_entry_time(entry: Any) -> datetime | None:
    for field in ("published_parsed", "updated_parsed"):
        struct = entry.get(field)
        if struct is not None:
            return datetime.fromtimestamp(calendar.timegm(struct), tz=UTC)
    return None


def _clean_summary(raw_summary: str) -> str:
    text = re.sub(r"<[^>]+>", " ", raw_summary or "")
    return " ".join(text.split())[:1000]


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
        parsed = feedparser.parse(response.text)

        cutoff = datetime.now(UTC) - timedelta(days=30)
        items: list[RawItem] = []
        for entry in parsed.entries[:limit]:
            title = (entry.get("title") or "").strip()
            link = (entry.get("link") or "").strip()
            if not title or not link:
                continue

            published_at = _parse_entry_time(entry)
            if published_at is not None and published_at < cutoff:
                continue

            summary = _clean_summary(entry.get("summary") or entry.get("description") or "")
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

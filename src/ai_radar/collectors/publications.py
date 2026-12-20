"""Extract only dates attached to the same announcement, never the page's crawl date."""

import re
from datetime import UTC, datetime, timedelta
from urllib.parse import quote, urljoin, urlsplit

from bs4 import BeautifulSoup

from ai_radar.models import RawItem, SourceDefinition


def _date(raw: str) -> datetime | None:
    for fmt in ("%B %d, %Y", "%b %d, %Y", "%Y-%m-%d"):
        try:
            return datetime.strptime(raw.strip(), fmt).replace(tzinfo=UTC)
        except ValueError:
            continue
    return None


def _article(
    source: SourceDefinition, title: str, link: str, published: datetime, summary: str = ""
) -> RawItem:
    return RawItem(
        source_id=source.id,
        category=source.category,
        credibility_tier=source.credibility_tier,
        title=title.strip(),
        url=urljoin(str(source.url), link),
        published_at=published,
        summary=" ".join(summary.split())[:1000],
    )


def _anthropic(source: SourceDefinition, soup: BeautifulSoup):
    for stamp in soup.select("time"):
        published = _date((stamp.get("datetime") or stamp.get_text(strip=True)).split("T")[0])
        if not published:
            continue
        card = stamp.parent.parent
        headline = card.select_one("a[href] h2, a[href] h3")
        if not headline:
            continue
        link = headline.find_parent("a")["href"]
        if urlsplit(urljoin(str(source.url), link)).hostname not in {
            "www.anthropic.com",
            "institute.anthropic.com",
            "anthropic.com",
        }:
            continue
        summary = next(
            (
                p.get_text(" ", strip=True)
                for p in card.select("a p, p")
                if len(p.get_text(strip=True)) > 30
            ),
            "",
        )
        yield _article(source, headline.get_text(" ", strip=True), link, published, summary)


def _benchmarks(source: SourceDefinition, soup: BeautifulSoup):
    for card in soup.select('a[href^="/articles/"]'):
        title = card.find("h3")
        stamp = card.find("p")
        if title and stamp and (published := _date(stamp.get_text(strip=True))):
            yield _article(source, title.get_text(" ", strip=True), card["href"], published)


def _batch(source: SourceDefinition, soup: BeautifulSoup):
    for card in soup.select("article"):
        title = card.select_one('a[aria-label][href^="/the-batch/"]')
        stamp = card.select_one('a[href^="/the-batch/tag/"], footer span')
        if title and stamp and (published := _date(stamp.get_text(strip=True))):
            yield _article(source, title["aria-label"], title["href"], published)


def _grok(source: SourceDefinition, soup: BeautifulSoup):
    # Current-year sections omit the year. Only infer it from a preceding annual
    # boundary on the page, so a January crawl cannot redate last December.
    previous = next(
        (int(m[1]) for h in soup.select("h2[id]") if (m := re.search(r"-(\d{4})$", h["id"]))), None
    )
    year = previous + 1 if previous else None
    for heading in soup.select("h2[id],h3[id]"):
        if heading.name == "h2":
            if match := re.search(r"-(\d{4})$", heading["id"]):
                year = int(match[1])
            continue
        body = heading.parent.parent
        label = body.find_previous_sibling("div")
        if not label:
            continue
        day = label.get_text(strip=True)
        if year and "," not in day:
            day = f"{day}, {year}"
        if published := _date(day):
            summary = " ".join(p.get_text() for p in body.select("p,li"))
            yield _article(
                source,
                "Grok API · " + heading.get_text(strip=True),
                "#" + heading["id"],
                published,
                summary,
            )


def _openai(source: SourceDefinition, markdown: str):
    # The API changelog has no named anchors. Use browser text fragments to
    # deep-link the release note and keep two same-day entries distinguishable.
    for block in re.split(r"(?m)^## ", markdown)[1:]:
        month, *entries = re.split(r"(?m)^### ", block)
        year = re.search(r"^[A-Za-z]+,\s+(\d{4})", month)
        if not year:
            continue
        for entry in entries:
            fields = entry.strip().split("\n\n", 2)
            if len(fields) != 3:
                continue
            day, _, note = fields
            if not (published := _date(f"{day.strip()}, {year[1]}")):
                continue
            body = re.sub(r"\[([^]]+)\]\([^)]+\)", r"\1", note)
            body = " ".join(body.replace("`", "").split())
            if not body:
                continue
            title = re.split(r"(?<=[.!?])\s+", body, 1)[0]
            fragment = quote(" ".join(title.split()[:18]), safe="").replace("-", "%2D")
            yield _article(
                source,
                "OpenAI API · " + title,
                f"{source.homepage}#:~:text={fragment}",
                published,
                body,
            )


_PAGES = {
    "anthropic-news": _anthropic,
    "anthropic-engineering": _anthropic,
    "anthropic-research": _anthropic,
    "artificial-analysis": _benchmarks,
    "deeplearning-ai-batch": _batch,
    "grok-release-notes": _grok,
}


def publications(source: SourceDefinition, content: str, limit: int) -> list[RawItem] | None:
    if source.id == "openai-changelog":
        rows = _openai(source, content)
    elif source.id in _PAGES:
        rows = _PAGES[source.id](source, BeautifulSoup(content, "html.parser"))
    else:
        return None
    now = datetime.now(UTC)
    items = {}
    for row in rows:
        if row.published_at and now - timedelta(days=45) <= row.published_at <= now:
            items.setdefault(row.url, row)
    return sorted(items.values(), key=lambda row: row.published_at, reverse=True)[:limit]

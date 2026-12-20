"""HTML web extraction collector using BeautifulSoup and Trafilatura."""

import re
from datetime import UTC, datetime, timedelta
from urllib.parse import urljoin, urlsplit

import httpx
import trafilatura
from bs4 import BeautifulSoup

from ai_radar.collectors.base import BaseCollector
from ai_radar.collectors.openings import handshake
from ai_radar.collectors.publications import publications
from ai_radar.models import RawItem, SourceDefinition

# UROP's application directory links to program pages alongside general university
# navigation. Some links are unlabeled images, others have very short names.
_UROP_RESOURCES = {
    "/urop-awards": "UROP Awards",
    "/research-discovery-program": "Research Discovery Program",
    "/symposium": "Undergraduate Research Symposium",
    "/project-pitch": "Project Pitch Challenge",
    "/research-roadmap": "Research Roadmap",
}


def _urop_resources(source: SourceDefinition, soup: BeautifulSoup, limit: int) -> list[RawItem]:
    content = soup.find("article") or soup.find("main") or soup
    for node in content.select("nav, footer, header, aside, [role=navigation]"):
        node.decompose()

    items: list[RawItem] = []
    seen: set[str] = set()
    summary = ""
    for node in content.select("h1, h2, h3, p, a[href]"):
        if len(items) >= limit:
            break
        if node.name != "a":
            summary = node.get_text(" ", strip=True) if node.name == "p" else ""
            continue
        parsed = urlsplit(urljoin(str(source.url), node["href"].strip()))
        path = parsed.path.rstrip("/")
        if parsed.scheme != "https" or parsed.netloc != "urop.uci.edu":
            continue
        if path not in _UROP_RESOURCES or path in seen:
            continue
        seen.add(path)
        items.append(
            RawItem(
                source_id=source.id,
                category=source.category,
                credibility_tier=source.credibility_tier,
                title=node.get_text(" ", strip=True) or _UROP_RESOURCES[path],
                url=parsed._replace(query="", fragment="").geturl(),
                summary=summary[:400],
            )
        )
    return items


def _deepseek_updates(source: SourceDefinition, soup: BeautifulSoup, limit: int) -> list[RawItem]:
    items = []
    for heading in soup.select("article h2"):
        if len(items) >= limit:
            break
        date = re.search(r"\d{4}-\d{2}-\d{2}", heading.get_text())
        if not date:
            continue
        published = datetime.fromisoformat(date[0]).replace(tzinfo=UTC)
        if published < datetime.now(UTC) - timedelta(days=45):
            continue
        title = summary = ""
        # Announcement links can be in the sidebar. Keep the dated anchor as fallback.
        path = re.compile(rf"^/(?:zh-cn/)?news/news{published:%y%m%d}/?$")
        link = soup.find("a", href=path)
        url = (
            urljoin(str(source.url), link["href"])
            if link
            else f"{source.url}#{heading.get('id', date[0])}"
        )
        for node in heading.find_next_siblings():
            if node.name == "h2":
                break
            if node.name == "h3" and not title:
                title = node.get_text(strip=True).strip("\u200b")
            if node.name == "p" and not summary:
                summary = node.get_text(strip=True)
        if title:
            items.append(
                RawItem(
                    source_id=source.id,
                    category=source.category,
                    credibility_tier=source.credibility_tier,
                    title=title,
                    url=url,
                    published_at=published,
                    summary=summary[:400],
                )
            )
    return items


def _benchmark_evidence(client: httpx.Client, items: list[RawItem]) -> None:
    """Get enough test conditions to interpret a number, without crawling the archive."""
    cutoff = datetime.now(UTC) - timedelta(days=7)
    for item in items[:5]:
        if not item.published_at or item.published_at < cutoff:
            continue
        if not item.url.startswith("https://artificialanalysis.ai/articles/"):
            continue
        try:
            response = client.get(item.url, follow_redirects=False, timeout=4)
        except httpx.HTTPError:
            continue
        if not response.is_success:
            continue
        page = BeautifulSoup(response.text, "html.parser")
        paragraphs = [p.get_text(" ", strip=True) for p in page.select("main p")]
        item.summary = " ".join(p for p in paragraphs if len(p) > 45)[:800]


class WebExtractCollector(BaseCollector):
    """Extract clean article/page content from public HTML pages."""

    def collect(
        self,
        source: SourceDefinition,
        client: httpx.Client,
        limit: int = 20,
    ) -> list[RawItem]:
        if source.url is None:
            return []

        base_url = str(source.url)
        response = self.fetch(client, base_url)
        html = response.text
        dated = publications(source, html, limit)
        if dated is not None:
            if source.id == "artificial-analysis":
                _benchmark_evidence(client, dated)
            return dated

        soup = BeautifulSoup(html, "html.parser")
        if source.id.startswith("handshake-"):
            return handshake(source, soup)[:limit]
        if source.id == "deepseek-news":
            return _deepseek_updates(source, soup, limit)
        if source.id == "uci-urop":
            return _urop_resources(source, soup, limit)

        extracted_text = (trafilatura.extract(html) or "").strip()
        og_tag = soup.find("meta", attrs={"property": "og:image"}) or soup.find(
            "meta", attrs={"name": "twitter:image"}
        )
        og_image = None
        if og_tag and og_tag.get("content"):
            og_image = urljoin(base_url, str(og_tag["content"]).strip())

        items: list[RawItem] = []
        seen_urls: set[str] = set()

        for anchor in soup.find_all("a", href=True):
            href = anchor["href"].strip()
            text = " ".join(anchor.get_text(" ", strip=True).split())
            if not text or len(text) < 20 or href.startswith(("#", "mailto:", "javascript:")):
                continue
            try:
                full_url = urljoin(base_url, href)
                parsed = urlsplit(full_url)
                if parsed.scheme not in ("https", "http") or not parsed.hostname or parsed.username:
                    continue
            except ValueError:
                continue
            if full_url == base_url or full_url in seen_urls:
                continue
            seen_urls.add(full_url)
            items.append(
                RawItem(
                    source_id=source.id,
                    category=source.category,
                    credibility_tier=source.credibility_tier,
                    title=text[:200],
                    url=full_url,
                    summary="",
                )
            )
            if len(items) >= limit:
                break

        if not items and extracted_text:
            page_title = (soup.title.get_text(strip=True) if soup.title else source.name)[:200]
            items.append(
                RawItem(
                    source_id=source.id,
                    category=source.category,
                    credibility_tier=source.credibility_tier,
                    title=page_title,
                    url=base_url,
                    summary=extracted_text[:1000],
                    image_url=og_image,
                )
            )

        return items

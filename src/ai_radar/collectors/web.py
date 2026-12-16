"""HTML web extraction collector using BeautifulSoup and Trafilatura."""

from urllib.parse import urljoin, urlsplit

import httpx
import trafilatura
from bs4 import BeautifulSoup

from ai_radar.collectors.base import BaseCollector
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

        soup = BeautifulSoup(html, "html.parser")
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
            full_url = urljoin(base_url, href)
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
                    summary=extracted_text[:400] if not items else "",
                    image_url=og_image,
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

"""Unit tests for Phase 2 collectors, Tenacity retry, and runner error isolation."""

import httpx

from ai_radar.collectors import APICollector, RSSCollector, WebExtractCollector, collect_sources
from ai_radar.models import (
    CredibilityTier,
    FetchFrequency,
    Language,
    SourceCategory,
    SourceDefinition,
    SourceType,
)


def _src(
    source_id: str,
    source_type: SourceType,
    url: str | None,
    category: SourceCategory = SourceCategory.COMPANY,
    enabled: bool = True,
) -> SourceDefinition:
    return SourceDefinition(
        id=source_id,
        name=source_id,
        category=category,
        source_type=source_type,
        url=url,
        credibility_tier=CredibilityTier.OFFICIAL,
        language=Language.EN,
        fetch_frequency=FetchFrequency.EVERY_4H,
        enabled=enabled,
    )


def test_rss_collector_parses_entries() -> None:
    rss = """<?xml version="1.0" encoding="UTF-8" ?>
    <rss version="2.0"><channel><title>Test Feed</title>
    <item>
      <title>New Model Release</title>
      <link>https://example.com/post-1</link>
      <pubDate>Thu, 10 Dec 2026 12:00:00 GMT</pubDate>
      <description>&lt;p&gt;Big update.&lt;/p&gt;</description>
    </item>
    </channel></rss>"""
    transport = httpx.MockTransport(lambda req: httpx.Response(200, text=rss))
    collector = RSSCollector(request_delay=0)
    with httpx.Client(transport=transport) as client:
        items = collector.collect(_src("rss-1", SourceType.RSS, "https://example.com/rss"), client)
    assert len(items) == 1
    assert items[0].title == "New Model Release"
    assert items[0].summary == "Big update."
    assert items[0].published_at is not None


def test_api_collector_greenhouse_and_hn() -> None:
    def handler(req: httpx.Request) -> httpx.Response:
        url = str(req.url)
        if "boards-api.greenhouse.io" in url:
            return httpx.Response(
                200,
                json={
                    "jobs": [
                        {
                            "id": 101,
                            "title": "ML Engineer Intern",
                            "absolute_url": "https://boards.greenhouse.io/acme/jobs/101",
                            "updated_at": "2026-12-10T10:00:00Z",
                            "location": {"name": "Irvine, CA"},
                        }
                    ]
                },
            )
        if "topstories.json" in url:
            return httpx.Response(200, json=[42])
        if "item/42.json" in url:
            return httpx.Response(
                200,
                json={
                    "id": 42,
                    "title": "Show HN: AI Radar",
                    "url": "https://example.com/ai-radar",
                    "time": 1765368000,
                    "score": 150,
                    "descendants": 20,
                    "by": "jay",
                },
            )
        return httpx.Response(404)

    transport = httpx.MockTransport(handler)
    collector = APICollector(request_delay=0)
    with httpx.Client(transport=transport) as client:
        gh_items = collector.collect(
            _src(
                "gh-acme",
                SourceType.OFFICIAL_API,
                "https://boards-api.greenhouse.io/v1/boards/acme/jobs",
                category=SourceCategory.JOBS,
            ),
            client,
        )
        hn_items = collector.collect(
            _src(
                "hn-top",
                SourceType.OFFICIAL_API,
                "https://hacker-news.firebaseio.com/v0/topstories.json",
                category=SourceCategory.COMMUNITY,
            ),
            client,
            limit=1,
        )
    assert len(gh_items) == 1
    assert "Irvine, CA" in gh_items[0].summary
    assert len(hn_items) == 1
    assert hn_items[0].title == "Show HN: AI Radar"


def test_web_extract_collector_links() -> None:
    html = """
    <html><head><title>Research News</title></head>
    <body>
      <main>
        <p>Latest research announcements from our lab.</p>
        <a href="/news/paper-2026">Introducing Efficient Reasoning Models for Everyone</a>
      </main>
    </body></html>
    """
    transport = httpx.MockTransport(lambda req: httpx.Response(200, text=html))
    collector = WebExtractCollector(request_delay=0)
    with httpx.Client(transport=transport) as client:
        items = collector.collect(
            _src("web-1", SourceType.WEB_EXTRACT, "https://example.com/news"), client
        )
    assert len(items) == 1
    assert items[0].url == "https://example.com/news/paper-2026"


def test_tenacity_retries_transient_503() -> None:
    attempts = 0

    def handler(req: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        if attempts < 2:
            return httpx.Response(503)
        return httpx.Response(
            200,
            text="<rss><channel><item><title>OK</title><link>https://x.com/1</link></item></channel></rss>",
        )

    transport = httpx.MockTransport(handler)
    collector = RSSCollector(request_delay=0)
    with httpx.Client(transport=transport) as client:
        items = collector.collect(_src("retry-src", SourceType.RSS, "https://x.com/rss"), client)
    assert attempts == 2
    assert len(items) == 1


def test_runner_isolates_source_failures() -> None:
    def handler(req: httpx.Request) -> httpx.Response:
        if "bad.example" in str(req.url):
            return httpx.Response(404)
        return httpx.Response(
            200,
            text="<rss><channel><item><title>Good</title><link>https://good.example/1</link></item></channel></rss>",
        )

    sources = [
        _src("bad", SourceType.RSS, "https://bad.example/rss"),
        _src("disabled", SourceType.RSS, "https://off.example/rss", enabled=False),
        _src("good", SourceType.RSS, "https://good.example/rss"),
    ]
    transport = httpx.MockTransport(handler)
    with httpx.Client(transport=transport) as client:
        items, health = collect_sources(sources, client=client, request_delay=0)

    assert len(items) == 1
    assert items[0].source_id == "good"
    status_by_id = {h.source_id: h.status for h in health}
    assert status_by_id == {"bad": "error", "disabled": "skipped", "good": "ok"}

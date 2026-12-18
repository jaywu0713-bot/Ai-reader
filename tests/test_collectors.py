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


def test_urop_application_page_keeps_programs_and_uses_section_summaries() -> None:
    html = """
    <nav><a href="/advisors/">Faculty Advisory Board</a></nav>
    <main><article>
      <h1>Apply for UROP Opportunities</h1><p>General overview of all programs.</p>
      <h2>UROP Awards</h2><p>Funding for undergraduate research.</p>
      <a href="/urop-awards/">UROP Awards</a>
      <a href="/urop-awards/#overview">See more information</a>
      <h2>Research Discovery Program</h2><p>Prepare to conduct research with a mentor.</p>
      <a href="/research-discovery-program/">The Research Discovery Program (RDP)</a>
      <h2>Not Sure Where to Start?</h2><p>Use the roadmap to find opportunities.</p>
      <a href="/research-roadmap/"><img alt=""></a>
      <footer><a href="/research-office/">Undergraduate Research Program Office</a></footer>
    </article></main>
    """
    transport = httpx.MockTransport(lambda req: httpx.Response(200, text=html))
    collector = WebExtractCollector(request_delay=0)
    source = _src(
        "uci-urop", SourceType.WEB_EXTRACT, "https://urop.uci.edu/apply/", SourceCategory.JOBS
    )
    with httpx.Client(transport=transport) as client:
        items = collector.collect(source, client)
        assert len(collector.collect(source, client, limit=1)) == 1
    assert [item.title for item in items] == [
        "UROP Awards",
        "The Research Discovery Program (RDP)",
        "Research Roadmap",
    ]
    assert items[0].summary == "Funding for undergraduate research."
    assert items[1].summary == "Prepare to conduct research with a mentor."
    assert items[2].url == "https://urop.uci.edu/research-roadmap/"


def test_urop_does_not_treat_navigation_or_fallback_page_as_opportunities() -> None:
    html = """
    <article><p>Undergraduate research office administration and general guidance.</p>
      <a href="/faculty-advisory-board/">Faculty Advisory Board</a>
      <a href="/contact/">Request a presentation</a>
      <a href="https://elsewhere.example/urop-awards/">Unrelated research site</a>
      <a href="javascript:void(0)">Undergraduate research opportunities</a>
    </article>
    """
    transport = httpx.MockTransport(lambda req: httpx.Response(200, text=html))
    source = _src(
        "uci-urop", SourceType.WEB_EXTRACT, "https://urop.uci.edu/apply/", SourceCategory.JOBS
    )
    with httpx.Client(transport=transport) as client:
        assert WebExtractCollector(request_delay=0).collect(source, client) == []


def test_greenhouse_filters_before_limiting_and_prioritizes_local_interns() -> None:
    jobs = [
        {"title": "AI Intern", "location": {"name": "Irvine, CA"}},
        {
            "title": "AI Internal Tools",
            "location": {"name": "Irvine, CA"},
            "absolute_url": "https://example.org/jobs/1",
        },
        {
            "title": "Software Engineer Intern",
            "location": {"name": "Torrance, CA"},
            "absolute_url": "https://example.org/jobs/2",
        },
    ]
    transport = httpx.MockTransport(lambda req: httpx.Response(200, json={"jobs": jobs}))
    source = _src(
        "greenhouse-acme",
        SourceType.OFFICIAL_API,
        "https://boards-api.greenhouse.io/v1/boards/acme/jobs",
        SourceCategory.JOBS,
    )
    with httpx.Client(transport=transport) as client:
        items = APICollector(request_delay=0).collect(source, client, limit=1)
    assert [item.title for item in items] == ["Software Engineer Intern"]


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


def test_deepseek_announcements_survive_url_cleanup():
    from datetime import UTC, datetime, timedelta

    from ai_radar.processing import clean_items, deduplicate_items

    today = datetime.now(UTC)
    earlier = today - timedelta(days=2)
    url = "https://api-docs.deepseek.com/zh-cn/updates/"
    html = f"""
    <aside><a href="/zh-cn/news/news{today:%y%m%d}/">More</a></aside>
    <article>
    <h2>{today:%Y-%m-%d}</h2><h3>DeepSeek-V4.1-Flash-1214</h3><p>New</p>
    <h2>{earlier:%Y-%m-%d}</h2><h3>DeepSeek-V4.1-Flash-1017</h3><p>Old</p>
    </article>"""
    with httpx.Client(
        transport=httpx.MockTransport(lambda _: httpx.Response(200, text=html))
    ) as client:
        raw = WebExtractCollector(request_delay=0).collect(
            _src("deepseek-news", SourceType.WEB_EXTRACT, url), client
        )
    assert raw[0].url.endswith(f"/news/news{today:%y%m%d}/")
    assert len(deduplicate_items(clean_items(raw))) == 2


def test_multisite_hybrid_ai_ranked_before_cutoff():
    jobs = [
        dict(title="Software Intern", location="Los Angeles, CA", jobUrl="https://example.org/1"),
        dict(title="AI Intern (PhD)", location="Irvine", jobUrl="https://example.org/2"),
        dict(
            title="AI Intern",
            location="Palo Alto, CA",
            jobUrl="https://example.org/3",
            isRemote=True,
            workplaceType="Hybrid",
            secondaryLocations=[{"location": "Irvine, CA"}],
            descriptionHtml="<p>Enrolled in a <strong>Bachelor’s</strong> or Master's program</p>",
        ),
        dict(title="AI Intern", location="Irvine", jobUrl="https://example.org/4", isRemote=True),
    ]
    source = _src(
        "ashby-acme",
        SourceType.OFFICIAL_API,
        "https://api.ashbyhq.com/posting-api/job-board/acme",
        SourceCategory.JOBS,
    )
    with httpx.Client(
        transport=httpx.MockTransport(lambda _: httpx.Response(200, json={"jobs": jobs}))
    ) as client:
        (row,) = APICollector(request_delay=0).collect(source, client, limit=1)
    assert row.url == "https://example.org/3"
    assert row.raw_metadata["focus"]["education"] == "bachelor"


def test_lever_job_evidence_excludes_hiring_notice():
    job = {
        "text": "Software Engineering Intern",
        "categories": {"location": "Torrance CA"},
        "hostedUrl": "https://jobs.lever.co/acme/1",
        "description": "We may use artificial intelligence to evaluate applicants.",
        "lists": [{"text": "Requirements", "content": "<li>Enrolled in a degree program</li>"}],
    }
    source = _src(
        "lever-acme",
        SourceType.OFFICIAL_API,
        "https://api.lever.co/v0/postings/acme?mode=json",
        SourceCategory.JOBS,
    )
    with httpx.Client(
        transport=httpx.MockTransport(lambda _: httpx.Response(200, json=[job]))
    ) as client:
        (row,) = APICollector(request_delay=0).collect(source, client)
    assert row.raw_metadata["focus"]["track"] == "related"
    assert row.raw_metadata["focus"]["education"] == "unknown"


def test_handshake_public_job_requires_current_local_posting():
    import json

    source = _src(
        "handshake-123",
        SourceType.WEB_EXTRACT,
        "https://app.joinhandshake.com/public/jobs/123",
        SourceCategory.JOBS,
    )
    job = {
        "@type": "JobPosting",
        "title": "AI Intern",
        "datePosted": "2026-10-01T00:00:00Z",
        "validThrough": "2099-03-01T03:00:00Z",
        "hiringOrganization": {"name": "Acme"},
        "jobLocation": {"address": {"addressLocality": "Los Angeles", "addressRegion": "CA"}},
        "description": "<p>Currently pursuing a bachelor’s degree</p>",
    }

    def response(_):
        return httpx.Response(
            200, text=f'<script type="application/ld+json">{json.dumps(job)}</script>'
        )

    collector = WebExtractCollector(request_delay=0)
    with httpx.Client(transport=httpx.MockTransport(response)) as client:
        (row,) = collector.collect(source, client)
        assert row.raw_metadata["focus"]["deadline"] == "2099-02-28"
        job["jobLocationType"] = "TELECOMMUTE"
        assert not collector.collect(source, client)
        del job["jobLocationType"]
        job["validThrough"] = "2000-03-01T00:00:00Z"
        assert not collector.collect(source, client)

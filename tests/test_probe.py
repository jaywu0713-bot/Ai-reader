"""Unit tests for Source connectivity probe logic using mocked HTTPX transport."""

import httpx

from ai_radar.models import (
    CredibilityTier,
    FetchFrequency,
    Language,
    SourceCategory,
    SourceDefinition,
    SourceType,
)
from ai_radar.probe import format_probe_markdown, probe_source, probe_sources


def _make_source(
    source_id: str = "test-src",
    source_type: SourceType = SourceType.RSS,
    url: str | None = "https://example.com/feed.xml",
) -> SourceDefinition:
    return SourceDefinition(
        id=source_id,
        name="Test Source",
        category=SourceCategory.COMPANY,
        source_type=source_type,
        url=url,
        credibility_tier=CredibilityTier.OFFICIAL,
        language=Language.EN,
        fetch_frequency=FetchFrequency.EVERY_4H,
    )


def test_probe_rss_verified() -> None:
    rss_xml = """<?xml version="1.0" encoding="UTF-8" ?>
    <rss version="2.0"><channel><title>AI News</title>
    <item><title>Hello</title><link>https://example.com/1</link></item>
    </channel></rss>"""
    transport = httpx.MockTransport(lambda req: httpx.Response(200, text=rss_xml))
    with httpx.Client(transport=transport) as client:
        res = probe_source(_make_source(), client)
    assert res.detected_status == "verified"
    assert res.item_count == 1


def test_probe_json_api_verified() -> None:
    transport = httpx.MockTransport(
        lambda req: httpx.Response(200, json={"jobs": [{"id": 1}, {"id": 2}]})
    )
    src = _make_source(source_type=SourceType.OFFICIAL_API, url="https://example.com/jobs.json")
    with httpx.Client(transport=transport) as client:
        res = probe_source(src, client)
    assert res.detected_status == "verified"
    assert res.item_count == 2


def test_probe_cloudflare_blocked() -> None:
    transport = httpx.MockTransport(
        lambda req: httpx.Response(
            403,
            headers={"server": "cloudflare"},
            text="<html><title>Just a moment...</title></html>",
        )
    )
    with httpx.Client(transport=transport) as client:
        res = probe_source(_make_source(), client)
    assert res.detected_status == "blocked"
    assert res.http_status == 403


def test_probe_sso_redirect_detected() -> None:
    def handler(req: httpx.Request) -> httpx.Response:
        if "login.uci.edu" in str(req.url):
            return httpx.Response(200, text="<html>UCInetID Password</html>")
        return httpx.Response(302, headers={"location": "https://login.uci.edu/ucinetid"})

    transport = httpx.MockTransport(handler)
    src = _make_source(source_type=SourceType.WEB_EXTRACT, url="https://career.uci.edu/")
    with httpx.Client(transport=transport, follow_redirects=True) as client:
        res = probe_source(src, client)
    assert res.detected_status == "sso_gated"


def test_probe_email_alert_skipped_and_markdown_formatted() -> None:
    src = _make_source(source_id="gmail-alerts", source_type=SourceType.EMAIL_ALERT, url=None)
    results = probe_sources([src])
    assert results[0].detected_status == "skipped"
    md = format_probe_markdown(results)
    assert "`gmail-alerts`" in md
    assert "**skipped**" in md

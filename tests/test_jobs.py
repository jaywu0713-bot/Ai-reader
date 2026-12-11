"""Unit tests for Phase 7 Gmail job alert parsing and local deterministic matching."""

import base64

import httpx

from ai_radar.jobs import fetch_gmail_job_alerts, match_jobs, parse_job_alert_email
from ai_radar.jobs.matcher import JobProfile
from ai_radar.models import CredibilityTier, RawItem, SourceCategory
from ai_radar.processing import clean_items


def test_parse_linkedin_html_job_alert() -> None:
    html = """
    <html><body>
      <p>New jobs matching AI Intern in Irvine, CA</p>
      <a href="https://www.linkedin.com/jobs/view/123456">Software Engineer Intern - AI</a>
      <a href="https://www.linkedin.com/feed/">Unsubscribe</a>
      <a href="https://app.joinhandshake.com/jobs/999">Undergraduate ML Research Assistant</a>
    </body></html>
    """
    items = parse_job_alert_email("Daily Job Alert", "jobs-noreply@linkedin.com", html)
    assert len(items) == 2
    assert items[0].title == "Software Engineer Intern - AI"
    assert "linkedin.com/jobs/view/123456" in items[0].url
    assert items[1].category == SourceCategory.JOBS


def test_fetch_gmail_job_alerts_with_mock_transport() -> None:
    html = '<a href="https://www.indeed.com/viewjob?jk=abc">Junior AI Developer (Remote)</a>'
    encoded = base64.urlsafe_b64encode(html.encode("utf-8")).decode("ascii").rstrip("=")

    def handler(req: httpx.Request) -> httpx.Response:
        url = str(req.url)
        if url.endswith("/messages") or "/messages?" in url:
            return httpx.Response(200, json={"messages": [{"id": "msg-1"}]})
        if "/messages/msg-1" in url:
            return httpx.Response(
                200,
                json={
                    "payload": {
                        "headers": [
                            {"name": "Subject", "value": "Indeed Job Alert"},
                            {"name": "From", "value": "alert@indeed.com"},
                        ],
                        "parts": [{"mimeType": "text/html", "body": {"data": encoded}}],
                    }
                },
            )
        return httpx.Response(404)

    transport = httpx.MockTransport(handler)
    with httpx.Client(transport=transport) as client:
        items = fetch_gmail_job_alerts(access_token="fake-token", client=client)

    assert len(items) == 1
    assert items[0].title == "Junior AI Developer (Remote)"


def test_local_job_matcher_ranks_irvine_intern_above_senior() -> None:
    profile = JobProfile(
        target_locations=["irvine", "baldwin park", "remote"],
        far_location_keywords=["new york", "nyc"],
        target_roles=["software engineer", "ai engineer"],
        entry_level_keywords=["intern", "junior"],
        senior_penalty_keywords=["staff", "8+ years"],
        skill_keywords=["python", "react"],
    )
    raw = [
        RawItem(
            source_id="greenhouse-acme",
            category=SourceCategory.JOBS,
            credibility_tier=CredibilityTier.OFFICIAL,
            title="Staff AI Engineer (8+ years)",
            url="https://boards.greenhouse.io/acme/jobs/1",
            summary="Location: New York, NY.",
        ),
        RawItem(
            source_id="gmail-job-alerts",
            category=SourceCategory.JOBS,
            credibility_tier=CredibilityTier.AGGREGATOR,
            title="Software Engineer Intern (Python / React)",
            url="https://www.linkedin.com/jobs/view/2",
            summary="Location: Baldwin Park, CA.",
        ),
    ]
    matches = match_jobs(clean_items(raw), profile=profile)
    assert len(matches) == 2
    assert matches[0].title == "Software Engineer Intern (Python / React)"
    assert matches[0].level_fit == "entry_or_intern"
    assert matches[0].location_fit == "local_or_remote"
    assert matches[0].eligible is True
    assert matches[0].match_score > matches[1].match_score
    assert matches[1].level_fit == "senior_mismatch"
    assert matches[1].location_fit == "too_far"
    assert matches[1].eligible is False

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


def _job(title: str, location: str, source: str = "greenhouse-acme") -> RawItem:
    return RawItem(
        source_id=source,
        category=SourceCategory.JOBS,
        credibility_tier=CredibilityTier.OFFICIAL,
        title=title,
        url="https://example.com/job",
        summary=f"Location: {location}",
        raw_metadata={"location": location},
    )


def test_job_matcher_checks_keyword_boundaries() -> None:
    job = _job("Internal University Operations, JavaScript and digital storage", "Irvine, CA")
    result = match_jobs(clean_items([job]))[0]
    assert result.level_fit == "neutral"
    assert result.matched_roles == []
    assert result.matched_skills == ["javascript"]
    assert result.eligible is False


def test_job_matcher_prioritizes_explicit_location_over_incidental_mentions() -> None:
    job = _job("Software Engineer Intern, supporting Los Angeles office", "New York, NY")
    result = match_jobs(clean_items([job]))[0]
    assert result.kind == "posting"
    assert result.location_fit == "too_far"
    assert result.eligible is False


def test_job_matcher_preserves_greater_la_scope_and_seniority_rules() -> None:
    jobs = [
        _job("Software Engineer Internship", "Torrance, CA"),
        _job("Software Engineer Intern", "Remote"),
        _job("Sr. Software Engineer, 3+ years", "Los Angeles, CA"),
    ]
    results = {result.title: result for result in match_jobs(clean_items(jobs))}
    assert results[jobs[0].title].eligible
    assert results[jobs[1].title].location_fit == "too_far"
    assert not results[jobs[1].title].eligible
    assert results[jobs[2].title].level_fit == "senior_mismatch"


def test_urop_resource_is_never_a_job_even_when_it_mentions_irvine_students() -> None:
    job = _job("UROP student opportunities", "Irvine, CA", source="uci-urop")
    result = match_jobs(clean_items([job]))[0]
    assert result.kind == "resource"
    assert result.eligible is False


def test_new_graduate_and_internship_variants() -> None:
    matches = match_jobs(
        clean_items(
            [
                _job("Software Engineering Internships", "Irvine, CA"),
                _job("Software Engineer - New Graduate", "Los Angeles, CA"),
            ]
        )
    )
    assert {m.title for m in matches if m.eligible} == {"Software Engineering Internships"}


def test_private_career_export_excludes_email_content_and_tracking(tmp_path, monkeypatch):
    import json

    from ai_radar import cli

    body = """
    <a href="https://www.linkedin.com/comm/jobs/view/123?tracking=private">ML Intern</a>
    <a href="https://uci.joinhandshake.com/stu/jobs/987?token=secret">AI Engineer</a>
    <a href="https://evil.example/linkedin.com/jobs/view/17">Lookalike</a>
    """
    rows = parse_job_alert_email("Private subject", "private@localhost", body)
    rows += parse_job_alert_email(
        "Private subject", "private@localhost", "https://linkedin.com/jobs/view/567"
    )
    monkeypatch.chdir(tmp_path)
    monkeypatch.setattr(cli, "fetch_gmail_job_alerts", lambda max_messages: rows)
    assert cli.main(["jobs-gmail", "--career-json"]) == 0
    output = tmp_path / "data/private-career.json"
    assert json.loads(output.read_text()) == [
        {"url": "https://www.linkedin.com/jobs/view/123/", "title": "ML Intern"},
        {"url": "https://uci.joinhandshake.com/stu/jobs/987", "title": "AI Engineer"},
        {"url": "https://www.linkedin.com/jobs/view/567/", "title": ""},
    ]
    assert list(tmp_path.rglob("*.*")) == [output]


def test_local_internship_excludes_homonyms_and_unrelated_levels():
    jobs = [
        _job("Software Intern", "Pasadena, TX"),
        _job("Intern Program Manager", "Los Angeles, USA"),
        _job("Remote Intern", "Irvine, CA"),
        _job("Data Co-op", "Seattle, WA; Long Beach, CA"),
    ]
    assert [m.title for m in match_jobs(clean_items(jobs)) if m.eligible] == ["Data Co-op"]


def test_ai_focus_requires_evidence_and_distinguishes_preferred_degrees():
    from ai_radar.jobs.focus import classify

    assert classify("AI Intern", ["Already completed a bachelor's degree"]).education == "unknown"
    assert (
        classify(
            "AI Intern", ["Must have a bachelor's degree and be enrolled in a master's program"]
        ).education
        == "graduate"
    )
    assert classify("ML Intern (Masters/PhD)", []).education == "graduate"
    assert (
        classify(
            "Business Operations Engineer Intern",
            ["Our platform is powered by AI to improve accuracy."],
        ).track
        == "other"
    )
    focus = classify(
        "Data Engineer Intern",
        [
            "Build machine learning pipelines",
            "Pursuing a bachelor's degree",
            "Preferred qualifications",
            "Pursuing a PhD",
        ],
    )
    assert focus.education == "bachelor" and focus.track == "applied"

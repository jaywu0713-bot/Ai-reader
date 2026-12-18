"""Shared normalization for employer boards and public Handshake JobPosting pages."""

import json
import re
from datetime import UTC, datetime
from zoneinfo import ZoneInfo

from bs4 import BeautifulSoup

from ai_radar.jobs.focus import Focus, classify
from ai_radar.jobs.matcher import JobProfile, is_local_internship, load_job_profile
from ai_radar.models import RawItem, SourceDefinition


def posting(
    source: SourceDefinition,
    profile: JobProfile,
    title: str,
    location: str,
    link: str,
    published: datetime | None,
    content: str,
    company: str,
    job_id: str | int | None,
    deadline: str = "",
) -> tuple[Focus, RawItem]:
    soup = BeautifulSoup(content or "", "html.parser")
    for node in soup.select("li,p,h2,h3,h4,div,br"):
        node.insert_after("\n")
    lines = [" ".join(x.split()) for x in soup.get_text().splitlines() if x.strip()]
    focus = classify(title, lines)
    focus.deadline = deadline
    ref = profile.linkedin_postings.get(link, "")
    if ref.isdigit():
        focus.linkedin_id = ref
    text = " ".join(lines)
    skills = ", ".join(
        k for k in profile.skill_keywords if re.search(rf"(?<!\w){re.escape(k)}(?!\w)", text, re.I)
    )
    summary = " | ".join(
        filter(
            None,
            [
                f"Location: {location}",
                company,
                focus.ai_evidence if focus.track == "applied" else "",
                focus.degree_evidence if focus.degree_evidence != title else "",
                skills,
            ],
        )
    )
    item = RawItem(
        source_id=source.id,
        category=source.category,
        credibility_tier=source.credibility_tier,
        title=title.strip(),
        url=link,
        published_at=published,
        summary=summary,
        raw_metadata={
            "location": location,
            "job_id": job_id,
            "company": company,
            "focus": focus.model_dump(),
        },
    )
    return focus, item


def handshake(source: SourceDefinition, soup: BeautifulSoup) -> list[RawItem]:
    profile = load_job_profile()
    for script in soup.select('script[type="application/ld+json"]'):
        data = json.loads(script.get_text())
        if not isinstance(data, dict) or data.get("@type") != "JobPosting":
            continue
        if data.get("jobLocationType") == "TELECOMMUTE" or not data.get("validThrough"):
            continue
        expires = datetime.fromisoformat(data["validThrough"])
        if not expires.tzinfo or expires <= datetime.now(UTC):
            continue
        places = data.get("jobLocation") or []
        locations = []
        for place in places if isinstance(places, list) else [places]:
            address = place.get("address", {})
            if address.get("addressRegion") in ("CA", "California"):
                locations.append(address.get("addressLocality", "") + ", CA")
        location = "; ".join(locations)
        if not is_local_internship(data.get("title", ""), location, profile):
            continue
        _, item = posting(
            source,
            profile,
            data["title"],
            location,
            str(source.url),
            datetime.fromisoformat(data["datePosted"]),
            data.get("description", ""),
            data["hiringOrganization"]["name"],
            source.id.split("-")[-1],
            expires.astimezone(ZoneInfo("America/Los_Angeles")).date().isoformat(),
        )
        return [item]
    return []

"""100% local deterministic job & internship matcher (zero PII sent to external LLMs)."""

import re
from pathlib import Path
from typing import Literal

import yaml
from pydantic import BaseModel, Field

from ai_radar.jobs.focus import Focus
from ai_radar.models import ProcessedItem

DEFAULT_JOB_PROFILE_PATH = Path("config/job_profile.yaml")


class JobProfile(BaseModel):
    linkedin_postings: dict[str, str] = Field(default_factory=dict)
    target_locations: list[str] = Field(default_factory=list)
    far_location_keywords: list[str] = Field(default_factory=list)
    target_roles: list[str] = Field(default_factory=list)
    entry_level_keywords: list[str] = Field(default_factory=list)
    senior_penalty_keywords: list[str] = Field(default_factory=list)
    skill_keywords: list[str] = Field(default_factory=list)


class JobMatchResult(BaseModel):
    focus: Focus | None = None
    company: str = ""
    location: str = ""
    item_id: str
    title: str
    source_id: str
    url: str
    match_score: int = Field(..., ge=0, le=100)
    kind: Literal["resource", "posting"] = "posting"
    matched_roles: list[str] = Field(default_factory=list)
    matched_locations: list[str] = Field(default_factory=list)
    matched_skills: list[str] = Field(default_factory=list)
    level_fit: str  # "entry_or_intern" | "neutral" | "senior_mismatch"
    location_fit: str = "unknown"  # "local_or_remote" | "unknown" | "too_far"
    eligible: bool = False


def load_job_profile(path: Path = DEFAULT_JOB_PROFILE_PATH) -> JobProfile:
    if not path.exists():
        return JobProfile()
    data = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    return JobProfile.model_validate(data)


def matching_keywords(text: str, keywords: list[str]) -> list[str]:
    """Match complete terms, including punctuation such as '3+ years' and 'Sr.'."""
    return [
        kw
        for kw in keywords
        if kw and re.search(rf"(?<!\w){re.escape(kw)}(?!\w)", text, re.IGNORECASE)
    ]


def is_local_internship(title: str, location: str, profile: JobProfile) -> bool:
    if not re.search(r"\b(intern(ship)?s?|co-op)\b|实习", title, re.I):
        return False
    if re.search(
        r"\b(sr|senior|staff|lead|principal|director|intern(ship)? (program )?manager)\b",
        title,
        re.I,
    ):
        return False
    if re.search(r"\bremote\b", location + " " + title, re.I):
        return False
    return any(
        matching_keywords(city, profile.target_locations)
        and not re.search(
            r",\s*(?!(?:CA|US|California)\b)(?:[A-Z]{2}|Texas|Arizona|Florida|New York|Illinois)\b",
            city,
            re.I,
        )
        for city in re.split(r"[;|/]|\s+or\s+", location)
    )


def score_job_item(item: ProcessedItem, profile: JobProfile) -> JobMatchResult:
    """Score a job/internship item locally against target roles, locations, and level."""
    if item.source_id == "uci-urop":
        return JobMatchResult(
            item_id=item.id,
            title=item.title,
            source_id=item.source_id,
            url=item.canonical_url,
            kind="resource",
            match_score=0,
            level_fit="neutral",
        )

    text = f"{item.title} {item.summary}"
    location_text = item.raw_metadata.get("location") or text
    roles = matching_keywords(text, profile.target_roles)
    locations = matching_keywords(location_text, profile.target_locations)
    far_hits = matching_keywords(location_text, profile.far_location_keywords)
    skills = matching_keywords(text, profile.skill_keywords)
    entry_hits = matching_keywords(text, profile.entry_level_keywords)
    senior_hits = matching_keywords(item.title, profile.senior_penalty_keywords)

    score = 25
    score += min(25, len(roles) * 15)
    score += min(15, len(skills) * 5)

    if locations:
        score += 20
        location_fit = "local_or_remote"
    elif far_hits:
        score -= 45
        location_fit = "too_far"
    else:
        location_fit = "unknown"

    if senior_hits:
        score -= 40
        level_fit = "senior_mismatch"
    elif entry_hits:
        score += 25
        level_fit = "entry_or_intern"
    else:
        level_fit = "neutral"

    clamped = max(0, min(100, score))
    eligible = is_local_internship(
        item.title, item.raw_metadata.get("location") or item.summary, profile
    )
    focus = (
        Focus.model_validate(item.raw_metadata["focus"]) if item.raw_metadata.get("focus") else None
    )
    return JobMatchResult(
        focus=focus,
        company=item.raw_metadata.get("company", ""),
        location=item.raw_metadata.get("location", ""),
        item_id=item.id,
        title=item.title,
        source_id=item.source_id,
        url=item.canonical_url,
        match_score=focus.priority if focus and eligible else clamped,
        matched_roles=roles,
        matched_locations=locations,
        matched_skills=skills,
        level_fit=level_fit,
        location_fit=location_fit,
        eligible=eligible,
    )


def match_jobs(
    items: list[ProcessedItem],
    profile: JobProfile | None = None,
) -> list[JobMatchResult]:
    """Score and rank job items descending by match_score."""
    active_profile = profile or load_job_profile()
    results = [score_job_item(item, active_profile) for item in items]
    results.sort(key=lambda r: r.match_score, reverse=True)
    return results

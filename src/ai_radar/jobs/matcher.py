"""100% local deterministic job & internship matcher (zero PII sent to external LLMs)."""

from pathlib import Path

import yaml
from pydantic import BaseModel, Field

from ai_radar.models import ProcessedItem

DEFAULT_JOB_PROFILE_PATH = Path("config/job_profile.yaml")


class JobProfile(BaseModel):
    target_locations: list[str] = Field(default_factory=list)
    far_location_keywords: list[str] = Field(default_factory=list)
    target_roles: list[str] = Field(default_factory=list)
    entry_level_keywords: list[str] = Field(default_factory=list)
    senior_penalty_keywords: list[str] = Field(default_factory=list)
    skill_keywords: list[str] = Field(default_factory=list)


class JobMatchResult(BaseModel):
    item_id: str
    title: str
    source_id: str
    url: str
    match_score: int = Field(..., ge=0, le=100)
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


def _find_matches(text: str, keywords: list[str]) -> list[str]:
    return [kw for kw in keywords if kw.lower() in text]


def score_job_item(item: ProcessedItem, profile: JobProfile) -> JobMatchResult:
    """Score a job/internship item locally against target roles, locations, and level."""
    text = f"{item.title} {item.summary}".lower()

    roles = _find_matches(text, profile.target_roles)
    locations = _find_matches(text, profile.target_locations)
    far_hits = _find_matches(text, profile.far_location_keywords)
    skills = _find_matches(text, profile.skill_keywords)
    entry_hits = _find_matches(text, profile.entry_level_keywords)
    senior_hits = _find_matches(text, profile.senior_penalty_keywords)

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
    eligible = (
        level_fit == "entry_or_intern"
        and location_fit == "local_or_remote"
        and clamped >= 50
    )
    return JobMatchResult(
        item_id=item.id,
        title=item.title,
        source_id=item.source_id,
        url=item.canonical_url,
        match_score=clamped,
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

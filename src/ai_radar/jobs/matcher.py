"""100% local deterministic job & internship matcher (zero PII sent to external LLMs)."""

from pathlib import Path

import yaml
from pydantic import BaseModel, Field

from ai_radar.models import ProcessedItem

DEFAULT_JOB_PROFILE_PATH = Path("config/job_profile.yaml")


class JobProfile(BaseModel):
    target_locations: list[str] = Field(default_factory=list)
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
    skills = _find_matches(text, profile.skill_keywords)
    entry_hits = _find_matches(text, profile.entry_level_keywords)
    senior_hits = _find_matches(text, profile.senior_penalty_keywords)

    score = 30  # base score for verified job-board item
    score += min(25, len(roles) * 15)
    score += min(20, len(locations) * 15)
    score += min(15, len(skills) * 5)
    if entry_hits:
        score += 20
        level_fit = "entry_or_intern"
    elif senior_hits:
        score -= 30
        level_fit = "senior_mismatch"
    else:
        level_fit = "neutral"

    clamped = max(0, min(100, score))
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

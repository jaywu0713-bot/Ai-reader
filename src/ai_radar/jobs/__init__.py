"""Local job matching and Gmail job alert parsing."""

from ai_radar.jobs.gmail_alerts import fetch_gmail_job_alerts, parse_job_alert_email
from ai_radar.jobs.matcher import JobMatchResult, JobProfile, load_job_profile, match_jobs

__all__ = [
    "JobMatchResult",
    "JobProfile",
    "fetch_gmail_job_alerts",
    "load_job_profile",
    "match_jobs",
    "parse_job_alert_email",
]

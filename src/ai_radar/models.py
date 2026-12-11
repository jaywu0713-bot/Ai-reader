"""Pydantic schemas for the AI Radar Source Registry and connectivity probe."""

from datetime import UTC, datetime
from enum import StrEnum
from typing import Any

from pydantic import BaseModel, Field, HttpUrl, model_validator


class SourceCategory(StrEnum):
    COMPANY = "company"
    MEDIA = "media"
    COMMUNITY = "community"
    OPENSOURCE = "opensource"
    RESEARCH = "research"
    JOBS = "jobs"
    LEARNING = "learning"


class SourceType(StrEnum):
    OFFICIAL_API = "official_api"
    RSS = "rss"
    EMAIL_ALERT = "email_alert"
    SEARCH_API = "search_api"
    WEB_EXTRACT = "web_extract"
    MANUAL_REVIEW = "manual_review"


class CredibilityTier(StrEnum):
    OFFICIAL = "official"
    MAINSTREAM_MEDIA = "mainstream_media"
    COMMUNITY = "community"
    ACADEMIC = "academic"
    AGGREGATOR = "aggregator"
    UNVERIFIED = "unverified"


class Language(StrEnum):
    EN = "en"
    ZH = "zh"
    BILINGUAL = "bilingual"


class FetchFrequency(StrEnum):
    EVERY_4H = "4h"
    EVERY_6H = "6h"
    EVERY_12H = "12h"
    DAILY = "24h"
    WEEKLY = "weekly"


class AuthType(StrEnum):
    NONE = "none"
    API_KEY = "api_key"
    OAUTH = "oauth"
    SSO = "sso"


class SourceStatus(StrEnum):
    CANDIDATE = "candidate"
    VERIFIED = "verified"
    BLOCKED = "blocked"
    SSO_GATED = "sso_gated"
    DEPRECATED = "deprecated"


class SourceDefinition(BaseModel):
    """Single information source entry in the YAML Source Registry."""

    id: str = Field(..., pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
    name: str = Field(..., min_length=1)
    category: SourceCategory
    source_type: SourceType
    url: HttpUrl | None = None
    homepage: HttpUrl | None = None
    credibility_tier: CredibilityTier
    language: Language
    fetch_frequency: FetchFrequency
    auth_required: AuthType = AuthType.NONE
    enabled: bool = True
    status: SourceStatus = SourceStatus.CANDIDATE
    notes: str | None = None

    @model_validator(mode="after")
    def validate_url_requirement(self) -> "SourceDefinition":
        """Require a URL for all source types except email alerts."""
        if self.source_type != SourceType.EMAIL_ALERT and self.url is None:
            raise ValueError(f"Source '{self.id}' of type '{self.source_type}' must define 'url'.")
        return self


class SourceFile(BaseModel):
    """Root wrapper for a category YAML file under config/sources/."""

    sources: list[SourceDefinition] = Field(default_factory=list)


class ProbeResult(BaseModel):
    """Structured result of a live HTTP connectivity & format probe."""

    source_id: str
    category: SourceCategory
    source_type: SourceType
    url: str | None = None
    http_status: int | None = None
    final_url: str | None = None
    content_type: str | None = None
    detected_status: str
    item_count: int | None = None
    detail: str


class RawItem(BaseModel):
    """Normalized item emitted by all collectors before Phase 3 deduplication."""

    source_id: str
    category: SourceCategory
    credibility_tier: CredibilityTier
    title: str = Field(..., min_length=1)
    url: str = Field(..., min_length=1)
    published_at: datetime | None = None
    summary: str = ""
    author: str | None = None
    image_url: str | None = None
    raw_metadata: dict[str, Any] = Field(default_factory=dict)
    collected_at: datetime = Field(default_factory=lambda: datetime.now(UTC))


class SourceHealth(BaseModel):
    """Execution health telemetry for a single collector run."""

    source_id: str
    category: SourceCategory
    status: str  # "ok" | "error" | "skipped"
    items_fetched: int = 0
    duration_ms: int = 0
    error_message: str | None = None
    checked_at: datetime = Field(default_factory=lambda: datetime.now(UTC))


class SourceRef(BaseModel):
    """Original source attribution preserved across deduplication and merging."""

    source_id: str
    url: str
    credibility_tier: CredibilityTier


class ProcessedItem(BaseModel):
    """Cleaned, deduplicated item ready for persistent storage and Phase 4 analysis."""

    id: str  # deterministic hash of canonical_url
    canonical_url: str
    content_hash: str
    cluster_id: str
    source_id: str
    category: SourceCategory
    credibility_tier: CredibilityTier
    title: str
    summary: str = ""
    author: str | None = None
    image_url: str | None = None
    published_at: datetime | None = None
    collected_at: datetime
    related_sources: list[SourceRef] = Field(default_factory=list)
    raw_metadata: dict[str, Any] = Field(default_factory=dict)


class KeyTermNote(BaseModel):
    """Short plain-language explanation for an unfamiliar term or entity in an item."""

    term: str = Field(..., min_length=1)
    explanation: str = Field(..., min_length=1)


class LLMAnalysisDraft(BaseModel):
    """Structured output returned by LLMProvider (never contains URLs or source names)."""

    item_id: str
    headline_zh: str = ""
    event_type: str = ""
    topic: str = ""
    entities: list[str] = Field(default_factory=list)
    summary_zh: str = ""
    what_happened: str = Field(..., min_length=1)
    why_important: str = Field(..., min_length=1)
    relevance_to_me: str = Field(..., min_length=1)
    action_advice: str = Field(..., min_length=1)
    subtext_and_context: str = ""
    key_terms: list[KeyTermNote] = Field(default_factory=list)
    credibility_stars: int | None = Field(default=None, ge=1, le=5)
    credibility_reason: str = ""
    student_relevance_level: str = ""  # "高" | "中" | "低"
    student_relevance_reason: str = ""
    importance_score: int = Field(..., ge=1, le=10)
    personal_relevance_score: int = Field(..., ge=1, le=10)
    tags: list[str] = Field(default_factory=list)


class LLMBatchResponse(BaseModel):
    """Batch response wrapper for structured LLM output."""

    analyses: list[LLMAnalysisDraft] = Field(default_factory=list)


class AnalyzedItem(BaseModel):
    """Final analyzed item answering all 6 required questions with verified attribution."""

    item_id: str
    title: str
    category: SourceCategory
    credibility_tier: CredibilityTier
    source_label: str
    original_url: str
    headline_zh: str = ""
    event_type: str = ""
    topic: str = ""
    entities: list[str] = Field(default_factory=list)
    summary_zh: str = ""
    what_happened: str
    why_important: str
    relevance_to_me: str
    action_advice: str
    subtext_and_context: str = ""
    key_terms: list[KeyTermNote] = Field(default_factory=list)
    credibility_stars: int | None = Field(default=None, ge=1, le=5)
    credibility_reason: str = ""
    student_relevance_level: str = ""
    student_relevance_reason: str = ""
    importance_score: int = Field(..., ge=1, le=10)
    personal_relevance_score: int = Field(..., ge=1, le=10)
    tags: list[str] = Field(default_factory=list)
    model_used: str
    analyzed_at: datetime = Field(default_factory=lambda: datetime.now(UTC))


class ModuleDigestDraft(BaseModel):
    """Structured per-module short essay returned by LLM (never contains URLs)."""

    headline: str = Field(..., min_length=1)
    dynamic_summary: str = Field(..., min_length=1)
    impact_summary: str = Field(..., min_length=1)
    action_advice: str = Field(..., min_length=1)
    student_relevance: str = Field(..., min_length=1)
    deep_analysis: str = Field(..., min_length=1)
    cited_item_ids: list[str] = Field(default_factory=list)


class DigestCitation(BaseModel):
    """Verified source link cited in a ModuleDigest."""

    item_id: str
    title: str
    url: str
    source_id: str
    credibility_tier: CredibilityTier
    image_url: str | None = None


class ModuleDigest(BaseModel):
    """Daily AI scannable digest + deep analysis for one of the 7 categories."""

    category: SourceCategory
    digest_date: str  # YYYY-MM-DD (UTC)
    headline: str
    dynamic_summary: str = ""
    impact_summary: str = ""
    action_advice: str = ""
    student_relevance: str = ""
    deep_analysis: str = ""
    short_essay: str = ""
    key_takeaways: list[str] = Field(default_factory=list)
    citations: list[DigestCitation] = Field(default_factory=list)
    model_used: str
    generated_at: datetime = Field(default_factory=lambda: datetime.now(UTC))

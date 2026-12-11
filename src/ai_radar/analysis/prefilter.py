"""Zero-cost rule-based pre-filtering before calling any LLM API."""

from pathlib import Path

import yaml
from pydantic import BaseModel, Field

from ai_radar.models import CredibilityTier, ProcessedItem

DEFAULT_KEYWORDS_PATH = Path("config/keywords.yaml")


class KeywordRules(BaseModel):
    boost_keywords: list[str] = Field(default_factory=list)
    noise_keywords: list[str] = Field(default_factory=list)
    min_prefilter_score: int = 0


def load_keyword_rules(path: Path = DEFAULT_KEYWORDS_PATH) -> KeywordRules:
    """Load keyword pre-filtering rules from YAML."""
    if not path.exists():
        return KeywordRules()
    data = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    return KeywordRules.model_validate(data)


def score_item(item: ProcessedItem, rules: KeywordRules) -> int:
    """Compute a deterministic relevance/signal score without using any LLM."""
    haystack = f"{item.title} {item.summary}".lower()
    score = 0
    for kw in rules.boost_keywords:
        if kw.lower() in haystack:
            score += 2
    for noise in rules.noise_keywords:
        if noise.lower() in haystack:
            score -= 3
    if item.credibility_tier in {CredibilityTier.OFFICIAL, CredibilityTier.ACADEMIC}:
        score += 1
    return score


def prefilter_items(
    items: list[ProcessedItem],
    rules: KeywordRules | None = None,
) -> list[ProcessedItem]:
    """Filter out low-signal noise and sort remaining items by descending rule score."""
    active_rules = rules or KeywordRules()
    scored: list[tuple[int, ProcessedItem]] = []
    for item in items:
        s = score_item(item, active_rules)
        if s >= active_rules.min_prefilter_score:
            scored.append((s, item))
    scored.sort(key=lambda pair: pair[0], reverse=True)
    return [item for _, item in scored]

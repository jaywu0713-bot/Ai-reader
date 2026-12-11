"""AI analysis pipeline, rule-based pre-filtering, and swappable LLM providers."""

from ai_radar.analysis.digest import CATEGORY_ZH_NAMES, generate_module_digests
from ai_radar.analysis.pipeline import run_analysis_pipeline
from ai_radar.analysis.prefilter import KeywordRules, load_keyword_rules, prefilter_items
from ai_radar.analysis.provider import (
    GeminiProvider,
    LLMProvider,
    MockLLMProvider,
    get_llm_provider,
)

__all__ = [
    "CATEGORY_ZH_NAMES",
    "GeminiProvider",
    "KeywordRules",
    "LLMProvider",
    "MockLLMProvider",
    "generate_module_digests",
    "get_llm_provider",
    "load_keyword_rules",
    "prefilter_items",
    "run_analysis_pipeline",
]

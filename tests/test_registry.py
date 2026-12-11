"""Unit tests for Source Registry schema validation and loading."""

from pathlib import Path

import pytest
from pydantic import ValidationError

from ai_radar.models import (
    CredibilityTier,
    FetchFrequency,
    Language,
    SourceCategory,
    SourceDefinition,
    SourceType,
)
from ai_radar.registry import DEFAULT_SOURCES_DIR, load_registry


def test_real_config_sources_are_valid() -> None:
    """All committed YAML files under config/sources/ must pass schema & ID checks."""
    sources = load_registry(DEFAULT_SOURCES_DIR)
    assert len(sources) >= 20
    categories = {s.category for s in sources}
    assert categories == set(SourceCategory)


def test_email_alert_allows_missing_url() -> None:
    src = SourceDefinition(
        id="gmail-alerts",
        name="Gmail Alerts",
        category=SourceCategory.JOBS,
        source_type=SourceType.EMAIL_ALERT,
        credibility_tier=CredibilityTier.AGGREGATOR,
        language=Language.EN,
        fetch_frequency=FetchFrequency.EVERY_6H,
    )
    assert src.url is None


def test_rss_requires_url() -> None:
    with pytest.raises(ValidationError, match="must define 'url'"):
        SourceDefinition(
            id="missing-url-rss",
            name="Broken RSS",
            category=SourceCategory.MEDIA,
            source_type=SourceType.RSS,
            credibility_tier=CredibilityTier.MAINSTREAM_MEDIA,
            language=Language.EN,
            fetch_frequency=FetchFrequency.EVERY_4H,
        )


def test_duplicate_ids_rejected(tmp_path: Path) -> None:
    (tmp_path / "a.yaml").write_text(
        """
sources:
  - id: dup-source
    name: First
    category: company
    source_type: rss
    url: https://example.com/1.xml
    credibility_tier: official
    language: en
    fetch_frequency: 4h
""",
        encoding="utf-8",
    )
    (tmp_path / "b.yaml").write_text(
        """
sources:
  - id: dup-source
    name: Second
    category: media
    source_type: rss
    url: https://example.com/2.xml
    credibility_tier: mainstream_media
    language: en
    fetch_frequency: 4h
""",
        encoding="utf-8",
    )
    with pytest.raises(ValueError, match="Duplicate source id 'dup-source'"):
        load_registry(tmp_path)

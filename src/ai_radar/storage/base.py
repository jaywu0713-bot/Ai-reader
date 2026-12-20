"""Abstract storage backend interface."""

from abc import ABC, abstractmethod
from typing import Any

from ai_radar.models import AnalyzedItem, ModuleDigest, ProcessedItem, SourceCategory, SourceHealth


class StorageBackend(ABC):
    """Storage interface decoupling pipeline logic from SQLite / Supabase."""

    def edition_items(self) -> list[ProcessedItem] | None:
        return None

    @abstractmethod
    def upsert_items(self, items: list[ProcessedItem]) -> tuple[int, int]:
        """Insert or update processed items. Returns (inserted_count, updated_count)."""

    @abstractmethod
    def record_health(self, reports: list[SourceHealth]) -> None:
        """Persist source health telemetry."""

    @abstractmethod
    def list_recent_items(
        self,
        category: SourceCategory | None = None,
        limit: int = 50,
    ) -> list[ProcessedItem]:
        """Return recent processed items ordered by published_at/collected_at desc."""

    @abstractmethod
    def get_stats(self) -> dict[str, Any]:
        """Return summary statistics for stored items and source health."""

    @abstractmethod
    def list_unanalyzed_items(
        self, limit: int = 50, category: SourceCategory | None = None
    ) -> list[ProcessedItem]:
        """Return stored items that do not yet have an entry in analyses."""

    @abstractmethod
    def upsert_analyses(self, analyses: list[AnalyzedItem]) -> int:
        """Persist analyzed items. Returns number of rows written."""

    @abstractmethod
    def list_top_analyses(self, limit: int = 20) -> list[AnalyzedItem]:
        """Return analyzed items ordered by importance and personal relevance."""

    @abstractmethod
    def upsert_module_digests(self, digests: list[ModuleDigest]) -> int:
        """Persist daily per-module AI digests. Returns count written."""

    @abstractmethod
    def list_latest_module_digests(self) -> list[ModuleDigest]:
        """Return the most recent ModuleDigest for each category."""

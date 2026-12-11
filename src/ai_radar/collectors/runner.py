"""Collector runner with per-source error isolation and health reporting."""

import time

import httpx

from ai_radar.collectors.api import APICollector
from ai_radar.collectors.base import USER_AGENT, BaseCollector
from ai_radar.collectors.rss import RSSCollector
from ai_radar.collectors.web import WebExtractCollector
from ai_radar.models import RawItem, SourceDefinition, SourceHealth, SourceType


def _build_collectors(request_delay: float = 0.2) -> dict[SourceType, BaseCollector]:
    return {
        SourceType.RSS: RSSCollector(request_delay=request_delay),
        SourceType.OFFICIAL_API: APICollector(request_delay=request_delay),
        SourceType.WEB_EXTRACT: WebExtractCollector(request_delay=request_delay),
    }


def collect_sources(
    sources: list[SourceDefinition],
    limit_per_source: int = 20,
    client: httpx.Client | None = None,
    request_delay: float = 0.2,
) -> tuple[list[RawItem], list[SourceHealth]]:
    """Run enabled collectors with per-source exception isolation."""
    collectors = _build_collectors(request_delay=request_delay)
    all_items: list[RawItem] = []
    health_reports: list[SourceHealth] = []

    def _run_with_client(active_client: httpx.Client) -> None:
        for src in sources:
            if not src.enabled:
                health_reports.append(
                    SourceHealth(
                        source_id=src.id,
                        category=src.category,
                        status="skipped",
                        error_message="Source disabled",
                    )
                )
                continue

            collector = collectors.get(src.source_type)
            if collector is None:
                health_reports.append(
                    SourceHealth(
                        source_id=src.id,
                        category=src.category,
                        status="skipped",
                        error_message=f"Unsupported source_type '{src.source_type}'",
                    )
                )
                continue

            start = time.monotonic()
            try:
                items = collector.collect(src, active_client, limit=limit_per_source)
                elapsed_ms = int((time.monotonic() - start) * 1000)
                all_items.extend(items)
                health_reports.append(
                    SourceHealth(
                        source_id=src.id,
                        category=src.category,
                        status="ok",
                        items_fetched=len(items),
                        duration_ms=elapsed_ms,
                    )
                )
            except Exception as exc:
                elapsed_ms = int((time.monotonic() - start) * 1000)
                health_reports.append(
                    SourceHealth(
                        source_id=src.id,
                        category=src.category,
                        status="error",
                        duration_ms=elapsed_ms,
                        error_message=f"{type(exc).__name__}: {exc}",
                    )
                )

    if client is not None:
        _run_with_client(client)
    else:
        with httpx.Client(
            headers={"User-Agent": USER_AGENT},
            timeout=15.0,
            follow_redirects=True,
        ) as managed_client:
            _run_with_client(managed_client)

    return all_items, health_reports

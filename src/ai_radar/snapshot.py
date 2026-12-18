"""Export one dashboard edition and consume that exact edition for notifications."""

import gzip
import json
from datetime import UTC, date, datetime
from pathlib import Path
from tempfile import NamedTemporaryFile
from typing import Any

import yaml

from ai_radar.jobs.matcher import load_job_profile, score_job_item
from ai_radar.models import AnalyzedItem, ModuleDigest, SourceCategory
from ai_radar.storage.sqlite_store import SQLiteStorage


def _replace(path: Path, content: bytes) -> None:
    """Readers must never see a file being written."""
    path.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=path.parent, delete=False) as out:
        temp = Path(out.name)
        try:
            out.write(content)
            out.close()
            temp.replace(path)
        finally:
            temp.unlink(missing_ok=True)


def export_snapshot(
    store: SQLiteStorage,
    output: Path,
    *,
    limit: int | None = None,
    history_dir: Path | None = None,
) -> dict[str, Any]:
    stats = store.get_stats()
    if not stats["total_items"]:
        raise ValueError("No collected items. Keeping the last valid snapshot.")
    if limit is not None and limit <= 0:
        raise ValueError("Export limit must be positive.")
    if limit is not None and history_dir is not None:
        raise ValueError("Daily history requires a full export. Omit --limit.")

    items = store.list_recent_items(limit=limit or stats["total_items"])
    # Recent and high-scoring are different orders. Never slice analyses by item rank.
    analyses = store.list_top_analyses(limit=stats["analyzed_items"])
    by_id = {a.item_id: a for a in analyses}
    digests = store.list_latest_module_digests()
    # A mixed database can also expose personal items through merged references
    # or digest citations. Reject it before refreshing either public artifact.
    public = Path("web/public").resolve()
    if history_dir is not None or output.resolve().is_relative_to(public):
        private = {"gmail-job-alerts", "browser-bookmark"}
        sources = {item.source_id for item in items}
        sources.update(ref.source_id for item in items for ref in item.related_sources)
        sources.update(c.source_id for digest in digests for c in digest.citations)
        if private & sources:
            raise ValueError("Personal sources detected. Export from a public-only database.")
    profile = load_job_profile()
    rows = []
    for item in items:
        analysis = by_id.get(item.id)
        match = score_job_item(item, profile) if item.category == SourceCategory.JOBS else None
        # Keep a public field allowlist. In particular, never dump raw collector metadata.
        row = item.model_dump(
            mode="json",
            include={
                "id",
                "title",
                "category",
                "credibility_tier",
                "source_id",
                "summary",
                "image_url",
                "published_at",
                "collected_at",
                "related_sources",
            },
        )
        row["original_url"] = item.canonical_url
        row["job_match"] = (
            match.model_dump(
                include={
                    "match_score",
                    "focus",
                    "location",
                    "company",
                    "level_fit",
                    "location_fit",
                    "eligible",
                    "kind",
                }
            )
            if match
            else None
        )
        row["analysis"] = (
            analysis.model_dump(
                mode="json",
                include={
                    "headline_zh",
                    "event_type",
                    "topic",
                    "entities",
                    "summary_zh",
                    "what_happened",
                    "why_important",
                    "relevance_to_me",
                    "action_advice",
                    "subtext_and_context",
                    "key_terms",
                    "credibility_stars",
                    "credibility_reason",
                    "student_relevance_level",
                    "student_relevance_reason",
                    "importance_score",
                    "personal_relevance_score",
                    "tags",
                    "model_used",
                    "analyzed_at",
                },
            )
            if analysis
            else None
        )
        rows.append(row)

    stats["exported_items"] = len(rows)
    if limit is None:
        ids = {item.id for item in items}
        cited = {c.item_id for digest in digests for c in digest.citations}
        if len(ids) != stats["total_items"] or (cited | by_id.keys()) - ids:
            raise ValueError("Incomplete snapshot. Check item, citation and analysis IDs.")

    glossary = Path("config/glossary.yaml")
    terms = yaml.safe_load(glossary.read_text(encoding="utf-8")) if glossary.exists() else {}
    now = datetime.now(UTC)
    payload = {
        "generated_at": now.isoformat(),
        "stats": stats,
        "module_digests": [d.model_dump(mode="json") for d in digests],
        "items": rows,
        "source_health": store.latest_source_health(),
        "glossary": (terms or {}).get("entries", []),
    }
    content = (json.dumps(payload, ensure_ascii=False, indent=2) + "\n").encode()
    if history_dir is not None:
        _replace(history_dir / f"{now.date()}.json.gz", gzip.compress(content, mtime=0))
    _replace(output, content)
    return payload


def read_brief_snapshot(
    path: Path, limit: int
) -> tuple[list[ModuleDigest], list[AnalyzedItem], dict[str, Any], date]:
    """Use the published digest, falling back to ranked analyses without a second DB."""
    payload = json.loads(path.read_text(encoding="utf-8"))
    digests = [ModuleDigest.model_validate(d) for d in payload["module_digests"]]
    analyses = []
    if not digests:
        for row in payload["items"]:
            if not row["analysis"]:
                continue
            analyses.append(
                AnalyzedItem(
                    **row["analysis"],
                    item_id=row["id"],
                    title=row["title"],
                    category=row["category"],
                    credibility_tier=row["credibility_tier"],
                    original_url=row["original_url"],
                    source_label=f"{row['credibility_tier']} · {row['source_id']}",
                )
            )
        analyses.sort(
            key=lambda a: (a.importance_score + a.personal_relevance_score, a.analyzed_at),
            reverse=True,
        )
    edition = datetime.fromisoformat(payload["generated_at"]).astimezone(UTC).date()
    return digests, analyses[:limit], payload["stats"], edition

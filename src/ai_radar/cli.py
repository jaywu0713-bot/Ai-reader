"""Command-line entry point for AI Radar."""

import argparse
import json
import sys
from datetime import UTC, datetime
from pathlib import Path
from tempfile import TemporaryDirectory

from ai_radar.analysis import generate_module_digests, get_llm_provider, run_analysis_pipeline
from ai_radar.career import generate_weekly_report
from ai_radar.collectors.runner import collect_sources
from ai_radar.history import INDEX, history_items
from ai_radar.jobs import fetch_gmail_job_alerts, match_jobs
from ai_radar.knowledge import answer_question
from ai_radar.models import CredibilityTier, RawItem, SourceCategory
from ai_radar.notifications import build_attention_brief, send_telegram_messages
from ai_radar.probe import format_probe_markdown, probe_sources
from ai_radar.processing import clean_items, deduplicate_items
from ai_radar.processing.edition import curate, history_memory
from ai_radar.registry import DEFAULT_SOURCES_DIR, load_registry
from ai_radar.snapshot import export_snapshot
from ai_radar.storage.sqlite_store import DEFAULT_DB_PATH, SQLiteStorage


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="ai-radar", description="AI Radar CLI")
    sub = parser.add_subparsers(dest="command", required=True)

    val = sub.add_parser("validate", help="Validate YAML Source Registry files")
    val.add_argument("--config-dir", type=Path, default=DEFAULT_SOURCES_DIR)

    prb = sub.add_parser("probe", help="Probe live connectivity for registered sources")
    prb.add_argument("--config-dir", type=Path, default=DEFAULT_SOURCES_DIR)
    prb.add_argument(
        "--category",
        type=SourceCategory,
        choices=list(SourceCategory),
        default=None,
    )
    prb.add_argument("--output", type=Path, default=None, help="Optional Markdown report path")

    col = sub.add_parser("collect", help="Collect raw items from enabled sources")
    col.add_argument("--config-dir", type=Path, default=DEFAULT_SOURCES_DIR)
    col.add_argument(
        "--category",
        type=SourceCategory,
        choices=list(SourceCategory),
        default=None,
    )
    col.add_argument("--limit", type=int, default=10, help="Max items per source")
    col.add_argument("--output", type=Path, default=None, help="Optional JSONL output path")

    ing = sub.add_parser("ingest", help="Collect, clean, deduplicate, and store items in SQLite")
    ing.add_argument("--config-dir", type=Path, default=DEFAULT_SOURCES_DIR)
    ing.add_argument(
        "--category",
        type=SourceCategory,
        choices=list(SourceCategory),
        default=None,
    )
    ing.add_argument("--limit", type=int, default=10, help="Max items per source")
    ing.add_argument(
        "--history-index", type=Path, default=INDEX, help="Rolling public event memory"
    )
    ing.add_argument("--db", type=Path, default=DEFAULT_DB_PATH, help="SQLite database path")

    sts = sub.add_parser("stats", help="Show local SQLite database statistics")
    sts.add_argument("--db", type=Path, default=DEFAULT_DB_PATH, help="SQLite database path")

    anz = sub.add_parser("analyze", help="Prefilter and analyze stored items via LLMProvider")
    anz.add_argument("--db", type=Path, default=DEFAULT_DB_PATH, help="SQLite database path")
    anz.add_argument("--limit", type=int, default=15, help="Max items to analyze")
    anz.add_argument("--batch-size", type=int, default=5, help="Items per LLM request")
    anz.add_argument("--mock", action="store_true", help="Use offline MockLLMProvider")

    dig = sub.add_parser("digest", help="Generate one AI short-essay digest per module")
    dig.add_argument(
        "--from-events",
        action="store_true",
        help="Reuse grounded event analyses without model calls",
    )
    dig.add_argument("--db", type=Path, default=DEFAULT_DB_PATH, help="SQLite database path")
    dig.add_argument("--limit-per-module", type=int, default=8, help="Max source items per module")
    dig.add_argument("--mock", action="store_true", help="Use offline MockLLMProvider")

    exp = sub.add_parser("export", help="Export SQLite data as static JSON for Web Dashboard")
    exp.add_argument("--db", type=Path, default=DEFAULT_DB_PATH, help="SQLite database path")
    exp.add_argument(
        "--output",
        type=Path,
        default=Path("web/public/data/radar.json"),
        help="Output JSON path",
    )
    exp.add_argument("--limit", type=int, help="Export only the N most recent items (default: all)")
    exp.add_argument(
        "--history-dir", type=Path, help="Archive the full edition as YYYY-MM-DD.json.gz"
    )

    brf = sub.add_parser("brief", help="Generate and optionally send daily Telegram brief")
    brief_source = brf.add_mutually_exclusive_group()
    brief_source.add_argument("--db", type=Path, default=DEFAULT_DB_PATH)
    brief_source.add_argument("--snapshot", type=Path, help="Use a published radar.json")
    brf.add_argument(
        "--limit", type=int, choices=range(1, 6), default=5, help="Ceiling; normally at most three"
    )
    brf.add_argument("--dry-run", action="store_true", help="Print brief without sending")
    brf.add_argument(
        "--mock", action="store_true", help="Compatibility flag; daily briefs are always local"
    )

    jmt = sub.add_parser("jobs-match", help="Score stored job items locally against job_profile")
    jmt.add_argument("--db", type=Path, default=DEFAULT_DB_PATH, help="SQLite database path")
    jmt.add_argument("--limit", type=int, default=15, help="Max jobs to display")
    jmt.add_argument("--all", action="store_true", help="Include senior/far-location jobs")

    jgm = sub.add_parser("jobs-gmail", help="Fetch and ingest job alerts via Gmail API")
    jgm.add_argument(
        "--career-json", action="store_true", help="Write private job links instead of ingesting"
    )
    jgm.add_argument("--db", type=Path, default=DEFAULT_DB_PATH, help="SQLite database path")
    jgm.add_argument("--limit", type=int, default=10, help="Max alert emails to parse")

    wkr = sub.add_parser("weekly-report", help="Generate weekly career & learning Markdown report")
    wkr.add_argument(
        "--history", type=Path, nargs="?", const=INDEX, help="Use public history index"
    )
    wkr.add_argument("--db", type=Path, default=DEFAULT_DB_PATH, help="SQLite database path")
    wkr.add_argument("--output", type=Path, default=None, help="Optional Markdown output path")

    sch = sub.add_parser("search", help="Full-text search across local knowledge base (FTS5)")
    sch.add_argument("query", help="Search keywords")
    sch.add_argument("--db", type=Path, default=DEFAULT_DB_PATH, help="SQLite database path")
    sch.add_argument("--limit", type=int, default=10, help="Max results")

    ask = sub.add_parser("ask", help="Citation-grounded RAG Q&A over local knowledge base")
    ask.add_argument("question", help="Question to ask")
    ask.add_argument(
        "--history", type=Path, nargs="?", const=INDEX, help="Use public history index"
    )
    ask.add_argument("--db", type=Path, default=DEFAULT_DB_PATH, help="SQLite database path")
    ask.add_argument("--limit", type=int, default=5, help="Max context items")
    ask.add_argument("--mock", action="store_true", help="Use offline retrieval summary")

    imp = sub.add_parser("import-json", help="Import bookmarked items exported from browser ext")
    imp.add_argument("json_file", type=Path, help="Path to exported JSON array or object")
    imp.add_argument("--db", type=Path, default=DEFAULT_DB_PATH, help="SQLite database path")
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)

    if args.command == "validate":
        sources = load_registry(args.config_dir)
        print(f"OK: validated {len(sources)} sources from {args.config_dir}")
        return 0

    if args.command == "probe":
        sources = load_registry(args.config_dir, category=args.category)
        results = probe_sources(sources)
        report = format_probe_markdown(results)
        print(report)
        if args.output is not None:
            args.output.parent.mkdir(parents=True, exist_ok=True)
            args.output.write_text(report + "\n", encoding="utf-8")
            print(f"\nSaved report to {args.output}")
        return 0

    if args.command == "collect":
        sources = load_registry(args.config_dir, category=args.category)
        items, health = collect_sources(sources, limit_per_source=args.limit)
        print(f"Collected {len(items)} items across {len(health)} sources:")
        for h in health:
            err = f" ({h.error_message})" if h.error_message else ""
            print(
                f"  - [{h.status}] {h.source_id}: {h.items_fetched} items ({h.duration_ms}ms){err}"
            )
        if args.output is not None:
            args.output.parent.mkdir(parents=True, exist_ok=True)
            lines = [item.model_dump_json() for item in items]
            args.output.write_text("\n".join(lines) + ("\n" if lines else ""), encoding="utf-8")
            print(f"\nSaved {len(items)} items to {args.output}")
        return 0

    if args.command == "ingest":
        sources = load_registry(args.config_dir, category=args.category)
        raw_items, health = collect_sources(sources, limit_per_source=args.limit)
        cleaned = clean_items(raw_items)
        now = datetime.now(UTC)
        memory = history_memory(args.history_index, now)
        with SQLiteStorage(args.db) as store:
            for previous in store.list_recent_items(limit=3000):
                if (now - previous.collected_at).days <= 30:
                    memory.remember(
                        {
                            **previous.model_dump(mode="json"),
                            "event": previous.raw_metadata.get("event"),
                            "original_url": previous.canonical_url,
                        }
                    )
            deduped, counts = curate(cleaned, memory, now)
            print("Event decisions:", counts)
            if not deduped:
                print("No usable records. Previous edition preserved.", file=sys.stderr)
                return 1
            inserted, updated = store.upsert_items(deduped, edition=(now, counts))
            store.record_health(health)
        print(
            f"Ingest complete: raw={len(raw_items)}, deduped={len(deduped)}, "
            f"inserted={inserted}, updated={updated} -> {args.db}"
        )
        return 0

    if args.command == "stats":
        with SQLiteStorage(args.db) as store:
            stats = store.get_stats()
        print(f"Database: {args.db}")
        print(f"Total items: {stats['total_items']} (analyzed: {stats['analyzed_items']})")
        print(f"By category: {stats['by_category']}")
        print(f"Health runs: {stats['health_runs']}")
        return 0

    if args.command == "analyze":
        with SQLiteStorage(args.db) as store:
            if args.limit == 0:
                store.record_analysis_status("disabled")
                print("Analysis disabled by --limit 0")
                return 0
            store.record_analysis_status("started")
            try:
                provider = get_llm_provider(mock=args.mock)
                analyzed = run_analysis_pipeline(
                    store, provider, limit=args.limit, batch_size=args.batch_size
                )
            except Exception:
                store.record_analysis_status("failed")
                raise
            status = "mock" if args.mock else "completed"
            store.record_analysis_status(status if analyzed else "no_candidates")
        print(f"Analyzed {len(analyzed)} items using {provider.model_name}:")
        for a in analyzed[:5]:
            print(
                f"  - [{a.importance_score}/10 | rel={a.personal_relevance_score}/10] "
                f"{a.title} ({a.source_label})"
            )
        return 0

    if args.command == "digest":
        with SQLiteStorage(args.db) as store:
            digests = generate_module_digests(
                store,
                max_items_per_module=args.limit_per_module,
                from_events=args.from_events,
                mock=args.mock,
            )
        print(f"Generated {len(digests)} module digest(s):")
        for d in digests:
            print(f"  - [{d.category.value}] {d.headline} ({len(d.citations)} citations)")
        return 0

    if args.command == "export":
        try:
            with SQLiteStorage(args.db) as store:
                payload = export_snapshot(
                    store, args.output, limit=args.limit, history_dir=args.history_dir
                )
        except ValueError as exc:
            print(f"Export failed: {exc}", file=sys.stderr)
            return 1
        stats = payload["stats"]
        print(
            f"Exported {stats['exported_items']}/{stats['total_items']} items to {args.output} "
            f"({stats['analyzed_items']} analyzed, run={stats['analysis_run']}, "
            f"{len(payload['module_digests'])} digests)"
        )
        return 0

    if args.command == "brief":
        if args.snapshot:
            payload = json.loads(args.snapshot.read_text(encoding="utf-8"))
        else:
            with TemporaryDirectory() as directory, SQLiteStorage(args.db) as store:
                payload = export_snapshot(store, Path(directory) / "brief.json")
        messages = [build_attention_brief(payload, limit=args.limit)]
        count_label = "attention brief"
        if args.dry_run:
            for i, msg in enumerate(messages, 1):
                print(f"--- Message {i}/{len(messages)} ({len(msg)} chars) ---")
                print(msg)
            return 0
        sent = send_telegram_messages(messages)
        print(f"Sent {sent} Telegram message(s) covering {count_label}.")
        return 0

    if args.command == "jobs-match":
        with SQLiteStorage(args.db) as store:
            job_items = store.list_recent_items(category=SourceCategory.JOBS, limit=200)
        all_matches = match_jobs(job_items)
        matches = (all_matches if args.all else [m for m in all_matches if m.eligible])[
            : args.limit
        ]
        scope = "jobs and resources" if args.all else "matching entry/local jobs"
        print(f"Showing {len(matches)} {scope} (out of {len(job_items)} stored):")
        for m in matches:
            locs = f" | loc={','.join(m.matched_locations)}" if m.matched_locations else ""
            skills = f" | skills={','.join(m.matched_skills)}" if m.matched_skills else ""
            print(
                f"  - [{m.match_score}/100 | {m.level_fit} | {m.location_fit}] "
                f"{m.title}{locs}{skills}"
            )
            print(f"    {m.url}")
        return 0

    if args.command == "jobs-gmail":
        raw_jobs = fetch_gmail_job_alerts(max_messages=args.limit)
        if args.career_json:
            from ai_radar.jobs.gmail_alerts import career_links

            links = career_links(raw_jobs)
            target = Path("data/private-career.json")
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(json.dumps(links, ensure_ascii=False, indent=2), encoding="utf-8")
            print(f"Exported {len(links)} job links to {target}")
            return 0
        deduped = deduplicate_items(clean_items(raw_jobs))
        with SQLiteStorage(args.db) as store:
            inserted, updated = store.upsert_items(deduped)
        print(
            f"Gmail job alerts: raw={len(raw_jobs)}, deduped={len(deduped)}, "
            f"inserted={inserted}, updated={updated}"
        )
        return 0

    if args.command == "weekly-report":
        if args.history:
            items = history_items(args.history, window=7)
            analyses = []
        else:
            with SQLiteStorage(args.db) as store:
                items = store.list_recent_items(limit=300)
                analyses = store.list_top_analyses(limit=10)
        report = generate_weekly_report(items, analyses)
        print(report)
        if args.output is not None:
            args.output.parent.mkdir(parents=True, exist_ok=True)
            args.output.write_text(report, encoding="utf-8")
            print(f"Saved weekly report to {args.output}")
        return 0

    if args.command == "search":
        with SQLiteStorage(args.db) as store:
            hits = store.search_items(args.query, limit=args.limit)
        print(f"Found {len(hits)} matching item(s) for '{args.query}':")
        for idx, item in enumerate(hits, 1):
            print(f"  {idx}. [{item.category.value} | {item.source_id}] {item.title}")
            print(f"     {item.canonical_url}")
        return 0

    if args.command == "ask":
        with SQLiteStorage(Path(":memory:") if args.history else args.db) as store:
            if args.history:
                store.upsert_items(history_items(args.history))
            result = answer_question(store, args.question, limit=args.limit, mock=args.mock)
        print(result.answer)
        if result.citations:
            print("\n参考来源：")
            for idx, c in enumerate(result.citations, 1):
                print(f"  [{idx}] {result.dates[idx - 1]} ({c.source_id}) {c.url}")
        return 0

    if args.command == "import-json":
        payload = json.loads(args.json_file.read_text(encoding="utf-8"))
        entries = payload if isinstance(payload, list) else [payload]
        raw_items = [
            RawItem(
                source_id=e.get("source_id", "browser-bookmark"),
                category=SourceCategory(e.get("category", "learning")),
                credibility_tier=CredibilityTier(e.get("credibility_tier", "community")),
                title=e["title"],
                url=e["url"],
                summary=e.get("summary", ""),
            )
            for e in entries
        ]
        deduped = deduplicate_items(clean_items(raw_items))
        with SQLiteStorage(args.db) as store:
            inserted, updated = store.upsert_items(deduped)
        print(f"Imported {len(deduped)} item(s): inserted={inserted}, updated={updated}")
        return 0

    return 1


if __name__ == "__main__":
    sys.exit(main())

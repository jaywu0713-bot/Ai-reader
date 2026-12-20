"""Local SQLite storage implementation (zero external dependencies)."""

import json
import sqlite3
from datetime import datetime
from pathlib import Path
from typing import Any

from ai_radar.models import (
    AnalyzedItem,
    CredibilityTier,
    DigestCitation,
    KeyTermNote,
    ModuleDigest,
    ProcessedItem,
    SourceCategory,
    SourceHealth,
    SourceRef,
)
from ai_radar.storage.base import StorageBackend

DEFAULT_DB_PATH = Path("data/ai_radar.db")

_SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS analysis_run (slot INTEGER PRIMARY KEY, status TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS current_edition (
    slot INTEGER PRIMARY KEY CHECK(slot=1),
    members TEXT NOT NULL,
    decisions TEXT NOT NULL,
    started_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS items (
    id TEXT PRIMARY KEY,
    canonical_url TEXT UNIQUE NOT NULL,
    content_hash TEXT NOT NULL,
    cluster_id TEXT NOT NULL,
    source_id TEXT NOT NULL,
    category TEXT NOT NULL,
    credibility_tier TEXT NOT NULL,
    title TEXT NOT NULL,
    summary TEXT NOT NULL DEFAULT '',
    author TEXT,
    image_url TEXT,
    published_at TEXT,
    collected_at TEXT NOT NULL,
    related_sources_json TEXT NOT NULL DEFAULT '[]',
    raw_metadata_json TEXT NOT NULL DEFAULT '{}'
);

CREATE INDEX IF NOT EXISTS idx_items_category ON items(category);
CREATE INDEX IF NOT EXISTS idx_items_content_hash ON items(content_hash);
CREATE INDEX IF NOT EXISTS idx_items_published_at ON items(published_at);

CREATE TABLE IF NOT EXISTS source_health (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    source_id TEXT NOT NULL,
    category TEXT NOT NULL,
    status TEXT NOT NULL,
    items_fetched INTEGER NOT NULL DEFAULT 0,
    duration_ms INTEGER NOT NULL DEFAULT 0,
    error_message TEXT,
    checked_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_health_source_id ON source_health(source_id);

CREATE TABLE IF NOT EXISTS analyses (
    item_id TEXT PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE,
    what_happened TEXT NOT NULL,
    why_important TEXT NOT NULL,
    relevance_to_me TEXT NOT NULL,
    action_advice TEXT NOT NULL,
    subtext_and_context TEXT NOT NULL DEFAULT '',
    key_terms_json TEXT NOT NULL DEFAULT '[]',
    headline_zh TEXT NOT NULL DEFAULT '',
    event_type TEXT NOT NULL DEFAULT '',
    topic TEXT NOT NULL DEFAULT '',
    entities_json TEXT NOT NULL DEFAULT '[]',
    summary_zh TEXT NOT NULL DEFAULT '',
    credibility_stars INTEGER,
    credibility_reason TEXT NOT NULL DEFAULT '',
    student_relevance_level TEXT NOT NULL DEFAULT '',
    student_relevance_reason TEXT NOT NULL DEFAULT '',
    importance_score INTEGER NOT NULL,
    personal_relevance_score INTEGER NOT NULL,
    tags_json TEXT NOT NULL DEFAULT '[]',
    model_used TEXT NOT NULL,
    analyzed_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_analyses_scores
    ON analyses(importance_score DESC, personal_relevance_score DESC);

CREATE VIRTUAL TABLE IF NOT EXISTS items_fts USING fts5(
    item_id UNINDEXED,
    title,
    summary,
    tokenize='porter unicode61'
);

CREATE TABLE IF NOT EXISTS module_digests (
    category TEXT NOT NULL,
    digest_date TEXT NOT NULL,
    headline TEXT NOT NULL,
    dynamic_summary TEXT NOT NULL DEFAULT '',
    impact_summary TEXT NOT NULL DEFAULT '',
    action_advice TEXT NOT NULL DEFAULT '',
    student_relevance TEXT NOT NULL DEFAULT '',
    deep_analysis TEXT NOT NULL DEFAULT '',
    short_essay TEXT NOT NULL DEFAULT '',
    key_takeaways_json TEXT NOT NULL DEFAULT '[]',
    citations_json TEXT NOT NULL DEFAULT '[]',
    model_used TEXT NOT NULL,
    generated_at TEXT NOT NULL,
    PRIMARY KEY (category, digest_date)
);
"""


def _parse_dt(val: str | None) -> datetime | None:
    return datetime.fromisoformat(val) if val else None


class SQLiteStorage(StorageBackend):
    """Persistent SQLite storage with idempotent upserts."""

    def __init__(self, db_path: Path = DEFAULT_DB_PATH) -> None:
        self.db_path = db_path
        db_path.parent.mkdir(parents=True, exist_ok=True)
        self._conn = sqlite3.connect(db_path)
        self._conn.row_factory = sqlite3.Row
        self._conn.executescript(_SCHEMA_SQL)
        self._ensure_columns()
        self._conn.commit()

    def _ensure_columns(self) -> None:
        item_cols = {row[1] for row in self._conn.execute("PRAGMA table_info(items)").fetchall()}
        if "image_url" not in item_cols:
            self._conn.execute("ALTER TABLE items ADD COLUMN image_url TEXT")
        anz_cols = {row[1] for row in self._conn.execute("PRAGMA table_info(analyses)").fetchall()}
        if "subtext_and_context" not in anz_cols:
            self._conn.execute(
                "ALTER TABLE analyses ADD COLUMN subtext_and_context TEXT NOT NULL DEFAULT ''"
            )
        if "key_terms_json" not in anz_cols:
            self._conn.execute(
                "ALTER TABLE analyses ADD COLUMN key_terms_json TEXT NOT NULL DEFAULT '[]'"
            )
        for col, ddl in (
            ("headline_zh", "TEXT NOT NULL DEFAULT ''"),
            ("event_type", "TEXT NOT NULL DEFAULT ''"),
            ("topic", "TEXT NOT NULL DEFAULT ''"),
            ("entities_json", "TEXT NOT NULL DEFAULT '[]'"),
            ("summary_zh", "TEXT NOT NULL DEFAULT ''"),
            ("credibility_stars", "INTEGER"),
            ("credibility_reason", "TEXT NOT NULL DEFAULT ''"),
            ("student_relevance_level", "TEXT NOT NULL DEFAULT ''"),
            ("student_relevance_reason", "TEXT NOT NULL DEFAULT ''"),
        ):
            if col not in anz_cols:
                self._conn.execute(f"ALTER TABLE analyses ADD COLUMN {col} {ddl}")
        dig_cols = {
            row[1] for row in self._conn.execute("PRAGMA table_info(module_digests)").fetchall()
        }
        for col in (
            "dynamic_summary",
            "impact_summary",
            "action_advice",
            "student_relevance",
            "deep_analysis",
        ):
            if col not in dig_cols:
                self._conn.execute(
                    f"ALTER TABLE module_digests ADD COLUMN {col} TEXT NOT NULL DEFAULT ''"
                )
        # Backfill FTS5 index for any items not yet indexed
        self._conn.execute(
            """
            INSERT INTO items_fts (item_id, title, summary)
            SELECT id, title, summary FROM items
            WHERE id NOT IN (SELECT item_id FROM items_fts)
            """
        )

    def close(self) -> None:
        self._conn.close()

    def __enter__(self) -> "SQLiteStorage":
        return self

    def __exit__(self, *_: object) -> None:
        self.close()

    def edition_items(self) -> list[ProcessedItem] | None:
        if not self.edition_info():
            return None
        rows = self._conn.execute("""
            SELECT items.* FROM current_edition, json_each(current_edition.members) AS m
            JOIN items ON items.id=m.value ORDER BY m.key
        """)
        return [self._row_to_processed(r) for r in rows]

    def analysis_status(self) -> str:
        row = self._conn.execute("SELECT status FROM analysis_run WHERE slot=1").fetchone()
        return row[0] if row else "not_run"

    def record_analysis_status(self, status: str) -> None:
        self._conn.execute("INSERT OR REPLACE INTO analysis_run VALUES (1,?)", (status,))
        self._conn.commit()

    def edition_info(self) -> dict[str, Any] | None:
        row = self._conn.execute("SELECT started_at,decisions FROM current_edition").fetchone()
        if row is None:
            return None
        return {"started_at": row["started_at"], "decisions": json.loads(row["decisions"])}

    def upsert_items(
        self, items: list[ProcessedItem], *, edition: tuple[datetime, dict[str, int]] | None = None
    ) -> tuple[int, int]:
        inserted = 0
        updated = 0

        if edition is not None:
            start, decisions = edition
            self._conn.execute("DELETE FROM analysis_run")
            self._conn.execute(
                "INSERT OR REPLACE INTO current_edition VALUES (1,?,?,?)",
                (json.dumps([i.id for i in items]), json.dumps(decisions), start.isoformat()),
            )
        for item in items:
            row = self._conn.execute(
                "SELECT related_sources_json FROM items WHERE canonical_url = ?",
                (item.canonical_url,),
            ).fetchone()

            merged_refs = list(item.related_sources)
            if row is not None:
                existing_refs = [
                    SourceRef.model_validate(r) for r in json.loads(row["related_sources_json"])
                ]
                seen_urls = {(r.source_id, r.url) for r in existing_refs}
                for ref in merged_refs:
                    if (ref.source_id, ref.url) not in seen_urls:
                        existing_refs.append(ref)
                        seen_urls.add((ref.source_id, ref.url))
                merged_refs = existing_refs
                updated += 1
            else:
                inserted += 1

            refs_json = json.dumps([r.model_dump() for r in merged_refs], ensure_ascii=False)
            meta_json = json.dumps(item.raw_metadata, ensure_ascii=False, default=str)

            self._conn.execute(
                """
                INSERT INTO items (
                    id, canonical_url, content_hash, cluster_id, source_id, category,
                    credibility_tier, title, summary, author, image_url, published_at,
                    collected_at, related_sources_json, raw_metadata_json
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(canonical_url) DO UPDATE SET
                    title = excluded.title,
                    cluster_id=excluded.cluster_id,
                    content_hash=excluded.content_hash,
                    category=excluded.category,
                    source_id=excluded.source_id,
                    credibility_tier=excluded.credibility_tier,
                    summary = CASE
                        WHEN items.category = 'jobs'
                            OR json_extract(excluded.raw_metadata_json, '$.event') IS NOT NULL
                        THEN excluded.summary
                        WHEN length(excluded.summary) > length(items.summary)
                        THEN excluded.summary ELSE items.summary
                    END,
                    raw_metadata_json = excluded.raw_metadata_json,
                    published_at = CASE
                        WHEN json_extract(excluded.raw_metadata_json,'$.event') IS NOT NULL
                        THEN excluded.published_at
                        ELSE COALESCE(excluded.published_at, items.published_at) END,
                    image_url = COALESCE(excluded.image_url, items.image_url),
                    related_sources_json = excluded.related_sources_json,
                    collected_at = excluded.collected_at
                """,
                (
                    item.id,
                    item.canonical_url,
                    item.content_hash,
                    item.cluster_id,
                    item.source_id,
                    item.category.value,
                    item.credibility_tier.value,
                    item.title,
                    item.summary,
                    item.author,
                    item.image_url,
                    item.published_at.isoformat() if item.published_at else None,
                    item.collected_at.isoformat(),
                    refs_json,
                    meta_json,
                ),
            )
            self._conn.execute("DELETE FROM items_fts WHERE item_id = ?", (item.id,))
            self._conn.execute(
                """INSERT INTO items_fts (item_id, title, summary)
                   SELECT id, title, summary FROM items WHERE id = ?""",
                (item.id,),
            )

        self._conn.commit()
        return inserted, updated

    def record_health(self, reports: list[SourceHealth]) -> None:
        self._conn.executemany(
            """
            INSERT INTO source_health (
                source_id, category, status, items_fetched, duration_ms, error_message, checked_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            [
                (
                    r.source_id,
                    r.category.value,
                    r.status,
                    r.items_fetched,
                    r.duration_ms,
                    r.error_message,
                    r.checked_at.isoformat(),
                )
                for r in reports
            ],
        )
        self._conn.commit()

    def latest_source_health(self) -> list[dict[str, Any]]:
        rows = self._conn.execute(
            """
            SELECT source_id, category, status, items_fetched, duration_ms,
                   error_message, checked_at
            FROM source_health
            WHERE id IN (SELECT MAX(id) FROM source_health GROUP BY source_id)
            ORDER BY source_id ASC
            """
        )
        return [dict(row) for row in rows]

    def list_recent_items(
        self,
        category: SourceCategory | None = None,
        limit: int = 50,
    ) -> list[ProcessedItem]:
        query = "SELECT * FROM items"
        params: list[Any] = []
        if category is not None:
            query += " WHERE category = ?"
            params.append(category.value)
        query += " ORDER BY COALESCE(published_at, collected_at) DESC LIMIT ?"
        params.append(limit)

        rows = self._conn.execute(query, params).fetchall()
        return [self._row_to_processed(row) for row in rows]

    def search_items(self, query: str, limit: int = 10) -> list[ProcessedItem]:
        """Search stored items using SQLite FTS5 BM25 ranking."""
        tokens = [t.strip() for t in query.split() if t.strip()]
        if not tokens:
            return []
        fts_query = " OR ".join(f'"{t.replace(chr(34), "")}"' for t in tokens)
        rows = self._conn.execute(
            """
            SELECT i.* FROM items_fts f
            JOIN items i ON f.item_id = i.id
            WHERE items_fts MATCH ?
            ORDER BY bm25(items_fts) ASC
            LIMIT ?
            """,
            (fts_query, limit),
        ).fetchall()
        return [self._row_to_processed(row) for row in rows]

    def _row_to_processed(self, row: sqlite3.Row) -> ProcessedItem:
        return ProcessedItem(
            id=row["id"],
            canonical_url=row["canonical_url"],
            content_hash=row["content_hash"],
            cluster_id=row["cluster_id"],
            source_id=row["source_id"],
            category=SourceCategory(row["category"]),
            credibility_tier=CredibilityTier(row["credibility_tier"]),
            title=row["title"],
            summary=row["summary"],
            author=row["author"],
            image_url=row["image_url"],
            published_at=_parse_dt(row["published_at"]),
            collected_at=datetime.fromisoformat(row["collected_at"]),
            related_sources=[
                SourceRef.model_validate(r) for r in json.loads(row["related_sources_json"])
            ],
            raw_metadata=json.loads(row["raw_metadata_json"]),
        )

    def list_unanalyzed_items(
        self, limit: int = 50, category: SourceCategory | None = None
    ) -> list[ProcessedItem]:
        rows = self._conn.execute(
            """
            SELECT i.* FROM items i
            LEFT JOIN analyses a ON i.id = a.item_id
            WHERE a.item_id IS NULL AND (? IS NULL OR i.category = ?)
            ORDER BY COALESCE(i.published_at, i.collected_at) DESC, i.id
            LIMIT ?
            """,
            (category, category, limit),
        ).fetchall()
        return [self._row_to_processed(row) for row in rows]

    def upsert_analyses(self, analyses: list[AnalyzedItem]) -> int:
        if not analyses:
            return 0
        self._conn.executemany(
            """
            INSERT INTO analyses (
                item_id, what_happened, why_important, relevance_to_me, action_advice,
                subtext_and_context, key_terms_json,
                headline_zh, event_type, topic, entities_json, summary_zh,
                credibility_stars, credibility_reason,
                student_relevance_level, student_relevance_reason,
                importance_score, personal_relevance_score, tags_json, model_used, analyzed_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(item_id) DO UPDATE SET
                what_happened = excluded.what_happened,
                why_important = excluded.why_important,
                relevance_to_me = excluded.relevance_to_me,
                action_advice = excluded.action_advice,
                subtext_and_context = excluded.subtext_and_context,
                key_terms_json = excluded.key_terms_json,
                headline_zh = excluded.headline_zh,
                event_type = excluded.event_type,
                topic = excluded.topic,
                entities_json = excluded.entities_json,
                summary_zh = excluded.summary_zh,
                credibility_stars = excluded.credibility_stars,
                credibility_reason = excluded.credibility_reason,
                student_relevance_level = excluded.student_relevance_level,
                student_relevance_reason = excluded.student_relevance_reason,
                importance_score = excluded.importance_score,
                personal_relevance_score = excluded.personal_relevance_score,
                tags_json = excluded.tags_json,
                model_used = excluded.model_used,
                analyzed_at = excluded.analyzed_at
            """,
            [
                (
                    a.item_id,
                    a.what_happened,
                    a.why_important,
                    a.relevance_to_me,
                    a.action_advice,
                    a.subtext_and_context,
                    json.dumps([kt.model_dump() for kt in a.key_terms], ensure_ascii=False),
                    a.headline_zh,
                    a.event_type,
                    a.topic,
                    json.dumps(a.entities, ensure_ascii=False),
                    a.summary_zh,
                    a.credibility_stars,
                    a.credibility_reason,
                    a.student_relevance_level,
                    a.student_relevance_reason,
                    a.importance_score,
                    a.personal_relevance_score,
                    json.dumps(a.tags, ensure_ascii=False),
                    a.model_used,
                    a.analyzed_at.isoformat(),
                )
                for a in analyses
            ],
        )
        self._conn.commit()
        return len(analyses)

    def list_top_analyses(self, limit: int = 20) -> list[AnalyzedItem]:
        rows = self._conn.execute(
            """
            SELECT a.*, i.title, i.category, i.credibility_tier, i.source_id, i.canonical_url
            FROM analyses a
            JOIN items i ON a.item_id = i.id
            ORDER BY (a.importance_score + a.personal_relevance_score) DESC, a.analyzed_at DESC
            LIMIT ?
            """,
            (limit,),
        ).fetchall()
        results: list[AnalyzedItem] = []
        for row in rows:
            tier = CredibilityTier(row["credibility_tier"])
            results.append(
                AnalyzedItem(
                    item_id=row["item_id"],
                    title=row["title"],
                    category=SourceCategory(row["category"]),
                    credibility_tier=tier,
                    source_label=f"{tier.value} · {row['source_id']}",
                    original_url=row["canonical_url"],
                    what_happened=row["what_happened"],
                    why_important=row["why_important"],
                    relevance_to_me=row["relevance_to_me"],
                    action_advice=row["action_advice"],
                    subtext_and_context=row["subtext_and_context"],
                    key_terms=[
                        KeyTermNote.model_validate(kt) for kt in json.loads(row["key_terms_json"])
                    ],
                    headline_zh=row["headline_zh"],
                    event_type=row["event_type"],
                    topic=row["topic"],
                    entities=json.loads(row["entities_json"]),
                    summary_zh=row["summary_zh"],
                    credibility_stars=row["credibility_stars"],
                    credibility_reason=row["credibility_reason"],
                    student_relevance_level=row["student_relevance_level"],
                    student_relevance_reason=row["student_relevance_reason"],
                    importance_score=row["importance_score"],
                    personal_relevance_score=row["personal_relevance_score"],
                    tags=json.loads(row["tags_json"]),
                    model_used=row["model_used"],
                    analyzed_at=datetime.fromisoformat(row["analyzed_at"]),
                )
            )
        return results

    def upsert_module_digests(self, digests: list[ModuleDigest]) -> int:
        if not digests:
            return 0
        self._conn.executemany(
            """
            INSERT INTO module_digests (
                category, digest_date, headline,
                dynamic_summary, impact_summary, action_advice, student_relevance, deep_analysis,
                short_essay, key_takeaways_json, citations_json, model_used, generated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(category, digest_date) DO UPDATE SET
                headline = excluded.headline,
                dynamic_summary = excluded.dynamic_summary,
                impact_summary = excluded.impact_summary,
                action_advice = excluded.action_advice,
                student_relevance = excluded.student_relevance,
                deep_analysis = excluded.deep_analysis,
                short_essay = excluded.short_essay,
                key_takeaways_json = excluded.key_takeaways_json,
                citations_json = excluded.citations_json,
                model_used = excluded.model_used,
                generated_at = excluded.generated_at
            """,
            [
                (
                    d.category.value,
                    d.digest_date,
                    d.headline,
                    d.dynamic_summary,
                    d.impact_summary,
                    d.action_advice,
                    d.student_relevance,
                    d.deep_analysis,
                    d.short_essay,
                    json.dumps(d.key_takeaways, ensure_ascii=False),
                    json.dumps([c.model_dump() for c in d.citations], ensure_ascii=False),
                    d.model_used,
                    d.generated_at.isoformat(),
                )
                for d in digests
            ],
        )
        self._conn.commit()
        return len(digests)

    def list_latest_module_digests(self) -> list[ModuleDigest]:
        rows = self._conn.execute(
            """
            SELECT m.* FROM module_digests m
            INNER JOIN (
                SELECT category, MAX(digest_date) AS max_date
                FROM module_digests
                GROUP BY category
            ) latest ON m.category = latest.category AND m.digest_date = latest.max_date
            ORDER BY m.category ASC
            """
        ).fetchall()
        return [
            ModuleDigest(
                category=SourceCategory(row["category"]),
                digest_date=row["digest_date"],
                headline=row["headline"],
                dynamic_summary=row["dynamic_summary"],
                impact_summary=row["impact_summary"],
                action_advice=row["action_advice"],
                student_relevance=row["student_relevance"],
                deep_analysis=row["deep_analysis"],
                short_essay=row["short_essay"],
                key_takeaways=json.loads(row["key_takeaways_json"]),
                citations=[
                    DigestCitation.model_validate(c) for c in json.loads(row["citations_json"])
                ],
                model_used=row["model_used"],
                generated_at=datetime.fromisoformat(row["generated_at"]),
            )
            for row in rows
        ]

    def get_stats(self) -> dict[str, Any]:
        total = self._conn.execute("SELECT COUNT(*) FROM items").fetchone()[0]
        analyzed = self._conn.execute("SELECT COUNT(*) FROM analyses").fetchone()[0]
        cat_rows = self._conn.execute(
            "SELECT category, COUNT(*) as cnt FROM items GROUP BY category ORDER BY cnt DESC"
        ).fetchall()
        health_rows = self._conn.execute(
            "SELECT status, COUNT(*) as cnt FROM source_health GROUP BY status"
        ).fetchall()
        return {
            "total_items": total,
            "analyzed_items": analyzed,
            "by_category": {row["category"]: row["cnt"] for row in cat_rows},
            "health_runs": {row["status"]: row["cnt"] for row in health_rows},
        }

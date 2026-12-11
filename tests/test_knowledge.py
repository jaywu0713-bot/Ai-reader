"""Unit tests for Phase 9 FTS5 search, citation-grounded RAG, and bookmark import."""

import json
from pathlib import Path

from ai_radar.cli import main
from ai_radar.knowledge import answer_question
from ai_radar.models import CredibilityTier, RawItem, SourceCategory
from ai_radar.processing import clean_items
from ai_radar.storage import SQLiteStorage


def test_fts5_search_and_rag_citations(tmp_path: Path) -> None:
    db_path = tmp_path / "kb.db"
    raw = [
        RawItem(
            source_id="anthropic-news",
            category=SourceCategory.COMPANY,
            credibility_tier=CredibilityTier.OFFICIAL,
            title="Introducing Model Context Protocol (MCP)",
            url="https://www.anthropic.com/news/mcp",
            summary="Open protocol connecting AI agents to external tools and data.",
        ),
        RawItem(
            source_id="arxiv-cs-ai",
            category=SourceCategory.RESEARCH,
            credibility_tier=CredibilityTier.ACADEMIC,
            title="Quantum Error Correction Advances",
            url="https://arxiv.org/abs/2612.00001",
            summary="Hardware fault tolerance study.",
        ),
    ]
    with SQLiteStorage(db_path) as store:
        store.upsert_items(clean_items(raw))
        hits = store.search_items("MCP protocol", limit=5)
        rag_hit = answer_question(store, "MCP", limit=5, mock=True)
        rag_miss = answer_question(store, "zzzznonexistentterm", limit=5, mock=True)

    assert len(hits) == 1
    assert hits[0].source_id == "anthropic-news"
    assert len(rag_hit.citations) == 1
    assert rag_hit.citations[0].url == "https://www.anthropic.com/news/mcp"
    assert rag_miss.citations == []
    assert "暂无" in rag_miss.answer


def test_import_json_cli_ingests_browser_bookmark(tmp_path: Path) -> None:
    db_path = tmp_path / "ext.db"
    json_path = tmp_path / "bookmark.json"
    json_path.write_text(
        json.dumps(
            [
                {
                    "source_id": "browser-bookmark",
                    "category": "learning",
                    "credibility_tier": "community",
                    "title": "Awesome MCP Servers List",
                    "url": "https://github.com/modelcontextprotocol/servers",
                    "summary": "Curated list of MCP servers.",
                }
            ]
        ),
        encoding="utf-8",
    )

    rc = main(["import-json", str(json_path), "--db", str(db_path)])
    assert rc == 0
    with SQLiteStorage(db_path) as store:
        hits = store.search_items("MCP", limit=5)
    assert len(hits) == 1
    assert hits[0].source_id == "browser-bookmark"

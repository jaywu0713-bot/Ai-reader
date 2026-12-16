import json

from ai_radar.cli import main
from ai_radar.history import history_items, update_index


def edition(day, items):
    return {
        "generated_at": f"2026-12-{day}T12:00:00+00:00",
        "stats": {"total_items": len(items)},
        "items": items,
    }


def row(identifier, source="openai-news"):
    return dict(
        id=identifier,
        original_url=f"https://example.org/{identifier}",
        title=identifier,
        category="company",
        source_id=source,
        credibility_tier="official",
        summary="SDK update",
        published_at=None,
    )


def test_index_preserves_real_dates_and_only_public_fields(tmp_path):
    path = tmp_path / "history.json"
    a, b = row("Alpha"), row("Beta")
    days = update_index(
        [edition("01", [a]), edition("03", [a, b, b, row("private", "gmail-job-alerts")])], path
    )
    assert [d["date"] for d in days] == ["2026-12-01", "2026-12-03"]
    assert len(days[-1]["items"]) == 2
    assert "private" not in path.read_text()
    assert len(history_items(path)) == 2
    older = edition("03", [a])
    older["generated_at"] = "2026-12-03T02:00:00+00:00"
    assert update_index([older], path) == days
    update_index([edition("31", [row("Gamma")])], path)
    assert len(json.loads(path.read_text())) == 2
    assert [i.title for i in history_items(path, 7)] == ["Gamma"]


def test_public_fts_and_weekly_report_do_not_touch_private_db(tmp_path, capsys):
    path = tmp_path / "history.json"
    db = tmp_path / "personal.db"
    update_index([edition("01", [row("Alpha")]), edition("12", [row("Beta")])], path)
    for term in ["Alpha", "Nonexistent"]:
        assert main(["ask", term, "--history", str(path), "--db", str(db), "--mock"]) == 0
        text = capsys.readouterr().out
        if term == "Alpha":
            assert "2026-12-01" in text and "https://example.org/Alpha" in text
        else:
            assert "暂无" in text and "https://" not in text
    assert main(["weekly-report", "--history", str(path), "--db", str(db)]) == 0
    report = capsys.readouterr().out
    assert "Beta" in report and "Alpha" not in report
    assert not db.exists()

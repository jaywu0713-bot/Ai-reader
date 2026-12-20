"""Build a rolling, public index from daily UTC editions. Never query personal databases."""

import gzip
import json
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any

from ai_radar.models import ProcessedItem
from ai_radar.registry import load_registry
from ai_radar.snapshot import _replace

INDEX = Path("web/public/data/history.json")


def update_index(snapshots: list[dict[str, Any]], output: Path = INDEX) -> list[dict[str, Any]]:
    allowed = {s.id for s in load_registry() if s.source_type.value != "email_alert"}
    days = {d["date"]: d for d in json.loads(output.read_text())} if output.exists() else {}
    for snapshot in snapshots:
        stamp = datetime.fromisoformat(snapshot["generated_at"]).astimezone(UTC).isoformat()
        day = stamp[:10]
        if day in days and days[day]["generated_at"] >= stamp:
            continue
        rows = {}
        for item in snapshot["items"]:
            if item["source_id"] not in allowed:
                continue
            url = item["original_url"]
            if not url.startswith(("https://", "http://")):
                continue
            event = item.get("event")
            rows[item["id"]] = {
                **{
                    k: item[k]
                    for k in (
                        "id",
                        "category",
                        "source_id",
                        "credibility_tier",
                        "original_url",
                        "title",
                        "published_at",
                    )
                },
                "summary": item["summary"][:600],
                **(
                    {
                        "event": {
                            k: event[k]
                            for k in ("id", "status", "models", "topic", "evidence", "score")
                            if k in event
                        }
                    }
                    if event
                    else {}
                ),
                **(
                    {
                        "related_sources": [
                            r for r in item["related_sources"] if r["source_id"] in allowed
                        ][:10]
                    }
                    if len(item.get("related_sources", [])) > 1
                    else {}
                ),
            }
        if rows:
            days[day] = {
                "date": day,
                "generated_at": stamp,
                "total": snapshot["stats"]["total_items"],
                "items": list(rows.values()),
            }
    if not days:
        raise ValueError("No public history")
    first = (date.fromisoformat(max(days)) - timedelta(days=29)).isoformat()
    result = [days[key] for key in sorted(days) if key >= first]
    _replace(output, json.dumps(result, ensure_ascii=False, indent=1).encode())
    return result


def history_items(path: Path, window: int = 30) -> list[ProcessedItem]:
    days = json.loads(path.read_text())
    start = date.fromisoformat(days[-1]["date"]) - timedelta(days=window - 1)
    latest = {}
    for day in days:
        if date.fromisoformat(day["date"]) < start:
            continue
        for row in day["items"]:
            key = row["id"]
            latest[key] = ProcessedItem(
                **row,
                canonical_url=row["original_url"],
                content_hash=key,
                cluster_id=key,
                collected_at=day["generated_at"],
            )
    return list(latest.values())


if __name__ == "__main__":
    current = json.loads(INDEX.with_name("radar.json").read_text())
    paths = [] if INDEX.exists() else sorted(Path("history").glob("*.json.gz"))[-30:]
    update_index([json.loads(gzip.decompress(p.read_bytes())) for p in paths] + [current])

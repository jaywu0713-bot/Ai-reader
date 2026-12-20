"""Read-only evaluation against a full historical snapshot; no API calls or writes."""

import argparse
import json
from datetime import datetime
from pathlib import Path

from ai_radar.history import INDEX
from ai_radar.models import ProcessedItem
from ai_radar.notifications import build_attention_brief
from ai_radar.processing.edition import curate, history_memory


def replay(data: dict, index: Path = INDEX) -> dict:
    now = datetime.fromisoformat(data["generated_at"])
    originals = {r["id"]: r for r in data["items"]}
    items = [
        ProcessedItem(
            **r,
            canonical_url=r["original_url"],
            cluster_id=r["id"],
            content_hash=r["id"],
            raw_metadata={"focus": (r.get("job_match") or {}).get("focus")},
        )
        for r in originals.values()
    ]
    selected, counts = curate(items, history_memory(index, now), now)
    rows = [
        {
            **originals[i.id],
            "event": i.raw_metadata["event"],
            "analysis": None,
            "related_sources": [s.model_dump(mode="json") for s in i.related_sources],
        }
        for i in selected
    ]
    return {
        **data,
        "items": rows,
        "stats": {"decisions": counts, "total_items": len(rows)},
        "module_digests": [],
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("snapshot", type=Path)
    parser.add_argument("--index", type=Path, default=INDEX)
    args = parser.parse_args()
    result = replay(json.loads(args.snapshot.read_text()), args.index)
    print(result["stats"])
    print(build_attention_brief(result))

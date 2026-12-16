import { useState, useEffect, useMemo } from "react";
import type { Day } from "../data/history";
import { useRadar } from "./shared";
import { validItem } from "../data/loader";

// Both panels use one index for the lifetime of the current dashboard edition.
let cached: Promise<Day[]> | undefined;
async function loadHistory(): Promise<Day[]> {
  const response = await fetch("/data/history.json", {
    cache: "no-cache",
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw Error("History unavailable");
  const days: Day[] = await response.json();
  if (!Array.isArray(days)) throw Error("Invalid index");
  return days.map((d) => {
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(d?.date) ||
      !Array.isArray(d.items) ||
      !d.items.every(validItem)
    )
      throw Error("Invalid history day");
    return {
      ...d,
      items: d.items.map((s) => ({
        ...s,
        analysis: null,
        related_sources: [],
        image_url: null,
        collected_at: d.date,
      })),
    };
  });
}
export function useHistory() {
  const { items, data } = useRadar();
  const [archive, set] = useState<Day[]>(),
    [failed, fail] = useState(false);
  useEffect(() => {
    let active = true;
    cached ??= loadHistory().catch((error) => {
      cached = undefined;
      throw error;
    });
    cached.then(
      (days) => {
        if (active) set(days);
      },
      () => {
        if (active) fail(true);
      },
    );
    return () => {
      active = false;
    };
  }, []);
  const days = useMemo(() => {
    const date = data.generated_at.slice(0, 10);
    return [
      ...(archive || []).filter((d) => d.date < date),
      { date, total: data.stats.total_items, items },
    ];
  }, [archive, items, data]);
  return {
    days,
    status: failed
      ? "历史索引不可用，仅展示本期。"
      : archive
        ? ""
        : "正在载入历史快照…",
  };
}

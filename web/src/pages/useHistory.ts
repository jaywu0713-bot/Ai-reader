import { useState, useEffect, useMemo } from "react";
import type { Day } from "../data/history";
import { useRadar } from "./shared";
export function useHistory() {
  const { items, data } = useRadar();
  const [archive, set] = useState<Day[]>(),
    [failed, fail] = useState(false);
  useEffect(() => {
    const ctrl = new AbortController();
    fetch("/data/history.json", { signal: ctrl.signal, cache: "no-cache" })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const days = await r.json();
        if (!Array.isArray(days)) throw Error();
        set(
          days.map((d: Day) => ({
            ...d,
            items: d.items.map((s) => ({
              ...s,
              analysis: null,
              related_sources: [],
              image_url: null,
              collected_at: d.date,
            })),
          })),
        );
      })
      .catch(() => {
        if (!ctrl.signal.aborted) fail(true);
      });
    return () => ctrl.abort();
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

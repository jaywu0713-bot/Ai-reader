import type { CredibilityTier, RadarItem, SourceCategory } from "../types";

export type SortMode = "recommended" | "recent";

export function isStale(generatedAt: string, now = Date.now()): boolean {
  // The daily workflow has 12 hours of leeway for scheduling delays.
  const generated = Date.parse(generatedAt);
  return !Number.isFinite(generated) || now - generated > 36 * 60 * 60 * 1000;
}

export function indexFeed(rows: RadarItem[]) {
  const byCategory: Record<string, number> = {};
  const seen = new Set<string>();
  const items = rows.filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    byCategory[item.category] = (byCategory[item.category] ?? 0) + 1;
    return true;
  });
  return { items, byCategory, analyzed: items.filter((row) => row.analysis).length };
}

export function isJobResource(item: RadarItem): boolean {
  return item.category === "jobs" && (
    item.job_match?.kind === "resource" || item.source_id === "uci-urop"
  );
}

export function categoryFeed(
  items: RadarItem[],
  category: SourceCategory | "all",
  eligibleJobsOnly: boolean
) {
  if (category === "all") return items;
  return items.filter((item) =>
    item.category === category &&
    (category !== "jobs" || !eligibleJobsOnly || (item.job_match?.eligible && !isJobResource(item)))
  );
}

function newestFirst(a: RadarItem, b: RadarItem): number {
  // Unknown publication times cannot outrank articles with known ones.
  const published = (item: RadarItem) => Date.parse(item.published_at ?? "") || 0;
  return published(b) - published(a) || Date.parse(b.collected_at) - Date.parse(a.collected_at);
}

function relevance(item: RadarItem): number {
  const ai = item.analysis;
  return ai ? ai.importance_score + ai.personal_relevance_score : -1;
}

function rankedFirst(a: RadarItem, b: RadarItem): number {
  return (
    relevance(b) - relevance(a) ||
    Number(!!b.summary) - Number(!!a.summary) ||
    newestFirst(a, b)
  );
}

export function recommendations(items: RadarItem[]): RadarItem[] {
  const ranked = [...items].sort(rankedFirst);
  const picks = new Set<RadarItem>();
  const sources = new Map<string, number>();
  const categories = new Set<SourceCategory>();
  // Pick three distinct lead categories, then cap each source at two of the
  // first twelve picks. Sparse feeds keep all remaining items in score order.
  for (const limit of [3, 12]) {
    for (const item of ranked) {
      if (picks.size >= limit) break;
      if (picks.has(item) || (limit === 3 && categories.has(item.category))) continue;
      const count = sources.get(item.source_id) ?? 0;
      if (count >= 2) continue;
      sources.set(item.source_id, count + 1);
      categories.add(item.category);
      picks.add(item);
    }
  }
  return [...picks, ...ranked.filter((item) => !picks.has(item))];
}

export function modelUpdates(items: RadarItem[], generated: string) {
  const latest = new Map<string,RadarItem>();
  const dates = Date.parse(generated);
  for (const item of [...items].sort(newestFirst)) {
    const age = dates - Date.parse(item.published_at ?? "");
    if (!(age >= 0 && age <= 30 * 86400000)) continue;
    const official = item.source_id === "deepseek-news";
    const vendor = official ? "deepseek-ai" : item.title.split("/")[0].toLowerCase();
    if (!official && !(
      ["deepseek-ai", "qwen", "zai-org", "moonshotai", "minimaxai"].includes(vendor) &&
      (item.source_id === "huggingface-models" || item.source_id === "hf-" + vendor)
    )) continue;
    if (!latest.has(vendor)) latest.set(vendor,item);
  }
  return [...latest.values()];
}

export function archiveResults(
  items: RadarItem[],
  query: string,
  tier: CredibilityTier | "all",
  sort: SortMode
): RadarItem[] {
  const terms = query.toLowerCase().split(/[\s/_-]+/).filter(Boolean);
  const matches = items.filter((item) => {
    if (tier !== "all" && tier !== item.credibility_tier) return false;
    if (!terms.length) return true;
    const ai = item.analysis;
    const text = [
      item.title, item.summary, item.source_id, ai?.headline_zh, ai?.summary_zh,
      ai?.what_happened, ai?.topic, ...(ai?.entities ?? []), ...(ai?.tags ?? []),
      ...(item.related_sources ?? []).map((source) => source.source_id),
    ];
    const haystack = text.join(" ").toLowerCase();
    return terms.every(term => haystack.includes(term));
  });
  return sort === "recent" ? matches.sort(newestFirst) : recommendations(matches);
}

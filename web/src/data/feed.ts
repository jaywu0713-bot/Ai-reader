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
  return {
    items,
    byCategory,
    analyzed: items.filter((row) => row.analysis).length,
  };
}

export function isJobResource(item: RadarItem): boolean {
  return (
    item.category === "jobs" &&
    (item.job_match?.kind === "resource" || item.source_id === "uci-urop")
  );
}

export function categoryFeed(
  items: RadarItem[],
  category: SourceCategory | "all",
  eligibleJobsOnly: boolean,
) {
  if (category === "all") return items;
  return items.filter(
    (item) =>
      item.category === category &&
      (category !== "jobs" ||
        !eligibleJobsOnly ||
        (item.job_match?.eligible && !isJobResource(item))),
  );
}

function newestFirst(a: RadarItem, b: RadarItem): number {
  // Unknown publication times cannot outrank articles with known ones.
  const published = (item: RadarItem) =>
    Date.parse(item.published_at ?? "") || 0;
  return (
    published(b) - published(a) ||
    Date.parse(b.collected_at) - Date.parse(a.collected_at)
  );
}

export const statusLabels = {
  new: "新事件",
  update: "新进展",
  repeat: "已报道",
  undated: "日期未核实",
  resource: "资源",
};

export function relevance(item: RadarItem): number {
  if (typeof item.event?.score === "number") return item.event.score;
  const ai = item.analysis;
  return ai ? (ai.importance_score + ai.personal_relevance_score) * 5 : -1;
}

export function isIncrement(item: RadarItem, generated: string): boolean {
  const age = Date.parse(generated) - Date.parse(item.published_at ?? "");
  if (!(age >= 0)) return false;
  if (!item.event) return age <= 72 * 3600000;
  return item.event.status === "new" || item.event.status === "update";
}

export function recommendations(items: RadarItem[]): RadarItem[] {
  return [...items].sort((a, b) => {
    const priority = (i: RadarItem) =>
      !i.event || ["new", "update"].includes(i.event.status) ? 1 : 0;
    return (
      priority(b) - priority(a) ||
      relevance(b) - relevance(a) ||
      newestFirst(a, b)
    );
  });
}

export function dailyHighlights(items: RadarItem[], generated: string) {
  return recommendations(
    items.filter(
      (i) =>
        i.category !== "jobs" &&
        isIncrement(i, generated) &&
        relevance(i) >= 60 &&
        i.credibility_tier !== "unverified" &&
        i.event?.evidence !== "未经证实",
    ),
  );
}

export const coreModels = [
  "GPT",
  "Claude",
  "Gemini",
  "Grok",
  "DeepSeek",
  "Qwen",
];
const legacyModels: [string, RegExp][] = [
  ["GPT", /(?:^|[^a-z])(?:chatgpt|gpt)(?![a-z])/i],
  ["Claude", /claude/i],
  ["Gemini", /gemini/i],
  ["Grok", /grok(?![a-z])/i],
  ["DeepSeek", /deepseek|深度求索/i],
  ["Qwen", /qwen|通义千问/i],
  ["Kimi", /kimi|moonshotai/i],
  ["GLM", /zai-org|glm-?\d/i],
  ["MiniMax", /minimax/i],
  ["Llama", /llama/i],
  ["Mistral", /mistral/i],
];

export function modelFamilies(item: RadarItem): string[] {
  if (item.category === "jobs") return [];
  if (Array.isArray(item.event?.models)) return item.event.models;
  // Legacy snapshots have no model metadata. Use original titles only.
  return legacyModels
    .filter(([, pattern]) => pattern.test(item.title))
    .map(([name]) => name);
}

export function evidenceLabel(item: RadarItem) {
  return (
    item.event?.evidence ||
    ({
      official: "官方来源",
      academic: "研究资料",
      mainstream_media: "媒体报道",
      aggregator: "聚合来源",
      community: "社区观点",
      unverified: "未经证实",
    }[item.credibility_tier] ??
      "来源待核实")
  );
}

export function modelUpdates(
  items: RadarItem[],
  generated: string,
  includePast = true,
) {
  const seen = new Set<string>();
  const matches = items.filter((i) => {
    const age = Date.parse(generated) - Date.parse(i.published_at ?? "");
    if (!(age >= 0 && age <= 30 * 86400000) || !modelFamilies(i).length)
      return false;
    return includePast || isIncrement(i, generated);
  });
  return recommendations(matches).filter((i) => {
    // Official release and vendor model repository were separate in older editions.
    const key =
      i.event?.id ||
      i.title
        .toLowerCase()
        .replace(/^[\w-]+\//, "")
        .replace(/\s*更新$/, "")
        .trim();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function sourceNames(item: RadarItem) {
  return [
    item.source_id,
    ...(item.related_sources ?? []).map((s) => s.source_id),
  ];
}

export function archiveResults(
  items: RadarItem[],
  query: string,
  tier: CredibilityTier | "all",
  sort: SortMode,
): RadarItem[] {
  const terms = query
    .toLowerCase()
    .split(/[\s/_-]+/)
    .filter(Boolean);
  const matches = items.filter((item) => {
    if (
      tier !== "all" &&
      tier !== item.credibility_tier &&
      !item.related_sources?.some((ref) => ref.credibility_tier === tier)
    )
      return false;
    if (!terms.length) return true;
    const ai = item.analysis;
    const text = [
      item.title,
      item.summary,
      item.source_id,
      ai?.headline_zh,
      ai?.summary_zh,
      ai?.what_happened,
      ai?.topic,
      ...(ai?.entities ?? []),
      ...(ai?.tags ?? []),
      ...sourceNames(item),
      ...modelFamilies(item),
      item.event?.delta,
      item.event?.topic,
      evidenceLabel(item),
      ai?.relevance_to_me,
      ai?.why_important,
    ];
    const haystack = text.join(" ").toLowerCase();
    return terms.every((term) => haystack.includes(term));
  });
  return sort === "recent"
    ? matches.sort(newestFirst)
    : recommendations(matches);
}

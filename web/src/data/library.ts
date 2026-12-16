import type { ModuleDigest, RadarItem } from "../types";
export type Story = RadarItem & { digest?: ModuleDigest };
export type Entry = {
  story: Story;
  saved: boolean;
  later: boolean;
  note: string;
  goal?: string;
  tags: string;
  read: number;
  updated: number;
};
export type Library = Record<string, Entry>;
export const libraryKey = "ai-radar.library.v2";

export function edition(d: ModuleDigest): Story {
  return {
    id: "digest:" + d.category + ":" + d.digest_date,
    category: d.category,
    digest: d,
    title: d.headline,
    summary: (d.dynamic_summary || d.short_essay).replace(/^【动态】\s*/, ""),
    source_id: "AI Radar",
    published_at: d.generated_at,
    collected_at: d.generated_at,
    credibility_tier: "aggregator",
    original_url: d.citations[0]?.url || "",
    related_sources: d.citations,
    image_url: null,
    analysis: null,
  };
}

const ids = new WeakMap<Story, string>();
export function identity(s: Story) {
  const existing = ids.get(s);
  if (existing) return existing;
  const id = canonicalId(s);
  ids.set(s, id);
  return id;
}
function canonicalId(s: Story) {
  if (s.digest || !s.original_url) return s.id;
  try {
    const url = new URL(s.original_url);
    url.hash = "";
    for (const k of [...url.searchParams.keys()])
      if (/^(utm_.*|fbclid|gclid)$/i.test(k)) url.searchParams.delete(k);
    url.searchParams.sort();
    url.pathname = url.pathname.replace(/\/+$/, "");
    // FNV-1a over the canonical URL, independent of daily database IDs.
    let h = 14695981039346656037n;
    for (const c of url.href)
      h = BigInt.asUintN(64, (h ^ BigInt(c.charCodeAt(0))) * 1099511628211n);
    return "url:" + h.toString(16);
  } catch {
    return "item:" + s.id;
  }
}
export function annotate(
  lib: Library,
  story: Story,
  patch: Partial<Omit<Entry, "story">>,
  now = Date.now(),
): Library {
  const key = identity(story);
  const next = {
    ...lib,
    [key]: {
      ...(lib[key] ?? {
        saved: false,
        later: false,
        note: "",
        tags: "",
        read: 0,
      }),
      story,
      ...patch,
      updated: now,
    },
  };
  // Bound passive history while always keeping explicit annotations.
  const passive = Object.entries(next)
    .filter(([, v]) => !v.saved && !v.later && !v.note && !v.tags && !v.goal)
    .sort((a, b) => b[1].read - a[1].read);
  for (const [id, v] of passive) if (!v.read) delete next[id];
  for (const [id] of passive.slice(150)) delete next[id];
  return next;
}
export function markdown(entries: Entry[]) {
  return [
    "# AI Radar · 知识库",
    ...entries.map(({ story: s, note, tags, saved, later, goal }) =>
      [
        "## " + (s.analysis?.headline_zh || s.title),
        [saved && "收藏", later && "学习清单", tags]
          .filter(Boolean)
          .join(" · "),
        s.analysis?.summary_zh || s.summary,
        goal && "学习目标 · " + goal,
        note,
        ...(s.digest
          ? s.digest.citations.map((c) => "[" + c.title + "](" + c.url + ")")
          : ["[" + s.source_id + "](" + s.original_url + ")"]),
      ]
        .filter(Boolean)
        .join("\n\n"),
    ),
  ].join("\n\n");
}

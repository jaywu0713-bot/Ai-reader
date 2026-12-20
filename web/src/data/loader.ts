import type { RadarItem, RadarPayload } from "../types";
const categories = new Set([
  "company",
  "media",
  "community",
  "opensource",
  "jobs",
  "learning",
  "research",
]);
export function webUrl(value: unknown): value is string {
  if (typeof value !== "string" || !/^https?:\/\//i.test(value)) return false;
  try {
    const u = new URL(value);
    return !u.username && !u.password;
  } catch {
    return false;
  }
}
export function validItem(item: Partial<RadarItem> | null): boolean {
  return (
    !!item?.id &&
    typeof item.title === "string" &&
    !!item.title.trim() &&
    typeof item.summary === "string" &&
    typeof item.source_id === "string" &&
    categories.has(item.category || "") &&
    webUrl(item.original_url)
  );
}
export function parseSnapshot(d: RadarPayload): RadarPayload {
  if (
    !d?.stats ||
    !Number.isFinite(Date.parse(d.generated_at)) ||
    !Array.isArray(d.items)
  )
    throw Error("Invalid radar payload");
  const items = d.items.filter(validItem).map((s) => ({
    ...s,
    event: s.event && {
      ...s.event,
      previous_url: webUrl(s.event.previous_url) ? s.event.previous_url : "",
    },
    image_url: webUrl(s.image_url) ? s.image_url : null,
    related_sources: Array.isArray(s.related_sources)
      ? s.related_sources.filter((r) => webUrl(r?.url))
      : [],
  }));
  if (d.items.length && !items.length) throw Error("Invalid radar entries");
  const module_digests = Array.isArray(d.module_digests)
    ? d.module_digests
        .filter(
          (m) =>
            categories.has(m?.category) &&
            Array.isArray(m.citations) &&
            typeof m.headline === "string" &&
            typeof m.short_essay === "string",
        )
        .map((m) => ({
          ...m,
          citations: m.citations.filter((c) => webUrl(c?.url)),
        }))
    : [];
  return {
    ...d,
    items,
    module_digests,
    source_health: Array.isArray(d.source_health)
      ? d.source_health.filter((h) => categories.has(h?.category))
      : [],
    glossary: Array.isArray(d.glossary) ? d.glossary : [],
  };
}
export async function loadRadarData(): Promise<RadarPayload> {
  const response = await fetch("/data/radar.json", {
    cache: "no-store",
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error("Failed to load dashboard");
  return parseSnapshot(await response.json());
}

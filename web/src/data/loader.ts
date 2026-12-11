import type { RadarPayload } from "../types";

export async function loadRadarData(): Promise<RadarPayload> {
  const response = await fetch("/data/radar.json", { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`Failed to load radar data (HTTP ${response.status})`);
  }
  return (await response.json()) as RadarPayload;
}

export type SourceCategory =
  | "company"
  | "media"
  | "community"
  | "opensource"
  | "research"
  | "jobs"
  | "learning";

export type CredibilityTier =
  | "official"
  | "academic"
  | "mainstream_media"
  | "community"
  | "aggregator"
  | "unverified";

export interface SourceRef {
  source_id: string;
  url: string;
  credibility_tier: CredibilityTier;
}

export interface KeyTermNote {
  term: string;
  explanation: string;
}

export interface GlossaryEntry {
  term: string;
  aliases: string[];
  kind: "concept" | "company" | "person";
  summary: string;
  context: string;
}

export interface ItemAnalysis {
  headline_zh?: string;
  event_type?: string;
  topic?: string;
  entities?: string[];
  summary_zh?: string;
  what_happened: string;
  why_important: string;
  relevance_to_me: string;
  action_advice: string;
  subtext_and_context?: string;
  key_terms?: KeyTermNote[];
  credibility_stars?: number | null;
  credibility_reason?: string;
  student_relevance_level?: "高" | "中" | "低" | "";
  student_relevance_reason?: string;
  importance_score: number;
  personal_relevance_score: number;
  tags: string[];
  model_used: string;
}

export interface JobFocus {
  track: "ai" | "applied" | "related" | "other";
  education: "bachelor" | "unknown" | "graduate";
  ai_evidence: string;
  degree_evidence: string;
  deadline?: string;
  restrictions?: string;
  linkedin_id?: string;
}

export interface JobMatchMeta {
  focus?: JobFocus | null;
  company?: string;
  location?: string;
  kind?: "resource" | "posting";
  match_score: number;
  level_fit: "entry_or_intern" | "neutral" | "senior_mismatch";
  location_fit: "local_or_remote" | "unknown" | "too_far";
  eligible: boolean;
}

// Older editions and compact history records may not carry the full metadata.
export interface RadarEvent {
  id: string;
  status: "new" | "update" | "repeat" | "undated" | "resource";
  score?: number;
  models?: string[];
  topic?: string;
  evidence?: string;
  delta?: string;
  previous_title?: string;
  previous_url?: string;
  previous_date?: string;
  brief_eligible?: boolean;
}

export interface RadarItem {
  event?: RadarEvent;
  id: string;
  title: string;
  category: SourceCategory;
  credibility_tier: CredibilityTier;
  source_id: string;
  original_url: string;
  summary: string;
  image_url: string | null;
  published_at: string | null;
  collected_at: string;
  related_sources: SourceRef[];
  job_match?: JobMatchMeta | null;
  analysis: ItemAnalysis | null;
}

export interface SourceHealthEntry {
  source_id: string;
  category: SourceCategory;
  status: "ok" | "error" | "skipped";
  items_fetched: number;
  duration_ms: number;
  error_message: string | null;
  checked_at: string;
}

export interface RadarStats {
  total_items: number;
  analyzed_items: number;
  by_category: Record<string, number>;
  health_runs: Record<string, number>;
}

export interface DigestCitation {
  item_id: string;
  title: string;
  url: string;
  source_id: string;
  credibility_tier: CredibilityTier;
  image_url?: string | null;
}

export interface ModuleDigest {
  category: SourceCategory;
  digest_date: string;
  headline: string;
  dynamic_summary?: string;
  impact_summary?: string;
  action_advice?: string;
  student_relevance?: string;
  deep_analysis?: string;
  short_essay: string;
  key_takeaways: string[];
  citations: DigestCitation[];
  model_used: string;
  generated_at: string;
}

export interface RadarPayload {
  generated_at: string;
  stats: RadarStats;
  module_digests?: ModuleDigest[];
  items: RadarItem[];
  source_health: SourceHealthEntry[];
  glossary?: GlossaryEntry[];
}

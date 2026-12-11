-- AI Radar Supabase PostgreSQL Schema + RLS Policies (Phase 3)
-- Designed to stay well within Supabase's 500 MB free tier by storing
-- normalized metadata and bounded summaries (never raw HTML or PDFs).

CREATE TABLE IF NOT EXISTS public.items (
    id TEXT PRIMARY KEY,
    canonical_url TEXT UNIQUE NOT NULL,
    content_hash TEXT NOT NULL,
    cluster_id TEXT NOT NULL,
    source_id TEXT NOT NULL,
    category TEXT NOT NULL,
    credibility_tier TEXT NOT NULL,
    title TEXT NOT NULL,
    summary TEXT NOT NULL DEFAULT '' CHECK (char_length(summary) <= 2000),
    author TEXT,
    image_url TEXT,
    published_at TIMESTAMPTZ,
    collected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    related_sources JSONB NOT NULL DEFAULT '[]'::jsonb,
    raw_metadata JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_items_category ON public.items (category);
CREATE INDEX IF NOT EXISTS idx_items_published_at ON public.items (published_at DESC);
CREATE INDEX IF NOT EXISTS idx_items_content_hash ON public.items (content_hash);

CREATE TABLE IF NOT EXISTS public.source_health (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    source_id TEXT NOT NULL,
    category TEXT NOT NULL,
    status TEXT NOT NULL,
    items_fetched INTEGER NOT NULL DEFAULT 0,
    duration_ms INTEGER NOT NULL DEFAULT 0,
    error_message TEXT,
    checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_health_source_id ON public.source_health (source_id, checked_at DESC);

-- Enable Row Level Security (RLS)
ALTER TABLE public.items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.source_health ENABLE ROW LEVEL SECURITY;

-- Public read-only access for Web Dashboard (anon key); writes require service_role
CREATE POLICY "Allow public read on items"
    ON public.items FOR SELECT
    TO anon, authenticated
    USING (true);

CREATE POLICY "Allow public read on source_health"
    ON public.source_health FOR SELECT
    TO anon, authenticated
    USING (true);

CREATE TABLE IF NOT EXISTS public.analyses (
    item_id TEXT PRIMARY KEY REFERENCES public.items(id) ON DELETE CASCADE,
    what_happened TEXT NOT NULL,
    why_important TEXT NOT NULL,
    relevance_to_me TEXT NOT NULL,
    action_advice TEXT NOT NULL,
    subtext_and_context TEXT NOT NULL DEFAULT '',
    key_terms JSONB NOT NULL DEFAULT '[]'::jsonb,
    headline_zh TEXT NOT NULL DEFAULT '',
    event_type TEXT NOT NULL DEFAULT '',
    topic TEXT NOT NULL DEFAULT '',
    entities JSONB NOT NULL DEFAULT '[]'::jsonb,
    summary_zh TEXT NOT NULL DEFAULT '',
    credibility_stars SMALLINT CHECK (credibility_stars BETWEEN 1 AND 5),
    credibility_reason TEXT NOT NULL DEFAULT '',
    student_relevance_level TEXT NOT NULL DEFAULT '',
    student_relevance_reason TEXT NOT NULL DEFAULT '',
    importance_score SMALLINT NOT NULL CHECK (importance_score BETWEEN 1 AND 10),
    personal_relevance_score SMALLINT NOT NULL CHECK (personal_relevance_score BETWEEN 1 AND 10),
    tags JSONB NOT NULL DEFAULT '[]'::jsonb,
    model_used TEXT NOT NULL,
    analyzed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_analyses_scores
    ON public.analyses (importance_score DESC, personal_relevance_score DESC);

ALTER TABLE public.analyses ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow public read on analyses"
    ON public.analyses FOR SELECT
    TO anon, authenticated
    USING (true);

CREATE TABLE IF NOT EXISTS public.module_digests (
    category TEXT NOT NULL,
    digest_date DATE NOT NULL,
    headline TEXT NOT NULL,
    dynamic_summary TEXT NOT NULL DEFAULT '',
    impact_summary TEXT NOT NULL DEFAULT '',
    action_advice TEXT NOT NULL DEFAULT '',
    student_relevance TEXT NOT NULL DEFAULT '',
    deep_analysis TEXT NOT NULL DEFAULT '',
    short_essay TEXT NOT NULL DEFAULT '',
    key_takeaways JSONB NOT NULL DEFAULT '[]'::jsonb,
    citations JSONB NOT NULL DEFAULT '[]'::jsonb,
    model_used TEXT NOT NULL,
    generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (category, digest_date)
);

ALTER TABLE public.module_digests ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow public read on module_digests"
    ON public.module_digests FOR SELECT
    TO anon, authenticated
    USING (true);

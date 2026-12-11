-- Optional Phase 9 Supabase pgvector extension for semantic similarity search.
-- Apply only when item volume grows large enough to justify vector embeddings.

CREATE EXTENSION IF NOT EXISTS vector;

ALTER TABLE public.items
    ADD COLUMN IF NOT EXISTS embedding vector(768);

CREATE INDEX IF NOT EXISTS idx_items_embedding
    ON public.items
    USING ivfflat (embedding vector_cosine_ops)
    WITH (lists = 50);

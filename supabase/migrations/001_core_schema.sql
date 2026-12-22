-- =============================================================================
-- 001_core_schema.sql
-- Purpose: Required PostgreSQL extensions and shared helper functions.
-- Prerequisites: Supabase PostgreSQL 15+ (run as postgres / SQL Editor owner).
-- Safety: Non-destructive and idempotent. Zero DROP/TRUNCATE statements.
-- =============================================================================

-- UUID generation (gen_random_uuid)
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Trigram similarity for fast username, prefix, and substring search
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- Accent-insensitive text normalization for search vectors
CREATE EXTENSION IF NOT EXISTS "unaccent";

-- Shared updated_at trigger function
-- Explicit search_path prevents search_path hijacking in PostgreSQL
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := timezone('utc', now());
  RETURN NEW;
END;
$$;

-- Safe username sanitizer used on user signup and profile updates
CREATE OR REPLACE FUNCTION public.normalize_username(raw_input text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  cleaned text;
BEGIN
  cleaned := lower(coalesce(raw_input, ''));
  cleaned := regexp_replace(cleaned, '[^a-z0-9._]+', '_', 'g');
  cleaned := regexp_replace(cleaned, '^[._]+|[._]+$', '', 'g');
  cleaned := regexp_replace(cleaned, '_{2,}', '_', 'g');
  IF length(cleaned) < 3 THEN
    cleaned := 'user_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
  END IF;
  RETURN left(cleaned, 30);
END;
$$;

-- Verification query (read-only)
-- SELECT extname, extversion FROM pg_extension WHERE extname IN ('pgcrypto', 'pg_trgm', 'unaccent');

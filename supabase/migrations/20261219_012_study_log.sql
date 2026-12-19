-- Migration: 20261219_012
-- Task: study log ("Nhật ký học") — one row per (user, card, day) a card was learned/reviewed
-- Date: 2026-12-19
-- Apply on Supabase SQL Editor (owner). Incremental on existing DB. NOT applied automatically.
--
-- Rules:
--   * Every authenticated user can READ every user's log.
--   * A user can only INSERT rows for themselves. Nobody can UPDATE or DELETE rows
--     through the API (the log is append-only).
--   * log_date is the calendar day in Europe/Helsinki, set by a trigger from now(),
--     never trusted from the client.
--   * Word / meaning / deck name are snapshotted by the trigger from vocab_items + decks,
--     so the log stays readable even when the card belongs to somebody's private deck
--     and survives later edits/deletes of the deck.

CREATE TABLE IF NOT EXISTS study_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  -- Nullable only so history survives deleting the card / deck (ON DELETE SET NULL).
  vocab_item_id uuid REFERENCES vocab_items(id) ON DELETE SET NULL,
  deck_id uuid REFERENCES decks(id) ON DELETE SET NULL,
  -- Snapshots, filled by study_log_before_insert() from vocab_items / decks.
  finnish_word text NOT NULL,
  translation text NOT NULL,
  deck_name text NOT NULL,
  -- 'new' = first time the card was learned, 'review' = scheduled SRS review.
  label text NOT NULL CHECK (label IN ('new', 'review')),
  -- Calendar day in Europe/Helsinki (set by trigger).
  log_date date NOT NULL DEFAULT (now() AT TIME ZONE 'Europe/Helsinki')::date,
  created_at timestamptz NOT NULL DEFAULT now(),
  -- One entry per card per day; the first label of the day wins ('new' beats a later 'review').
  CONSTRAINT study_log_user_vocab_day_unique UNIQUE (user_id, vocab_item_id, log_date)
);

CREATE INDEX IF NOT EXISTS study_log_user_date_idx ON study_log (user_id, log_date DESC);
CREATE INDEX IF NOT EXISTS study_log_date_idx ON study_log (log_date DESC);

-- Fill server-controlled columns. SECURITY INVOKER on purpose: the caller's RLS applies to
-- vocab_items / decks, so a user can only log cards they are allowed to see.
CREATE OR REPLACE FUNCTION public.study_log_before_insert()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_word text;
  v_translation text;
  v_deck_id uuid;
  v_deck_name text;
BEGIN
  IF NEW.vocab_item_id IS NULL THEN
    RAISE EXCEPTION 'study_log.vocab_item_id is required' USING ERRCODE = '23502';
  END IF;

  SELECT v.finnish_word, v.translation, d.id, d.name
    INTO v_word, v_translation, v_deck_id, v_deck_name
  FROM vocab_items v
  JOIN decks d ON d.id = v.deck_id
  WHERE v.id = NEW.vocab_item_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'vocab item not found or not visible' USING ERRCODE = '42501';
  END IF;

  NEW.finnish_word := v_word;
  NEW.translation := v_translation;
  NEW.deck_id := v_deck_id;
  NEW.deck_name := v_deck_name;
  NEW.created_at := now();
  NEW.log_date := (NEW.created_at AT TIME ZONE 'Europe/Helsinki')::date;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS study_log_before_insert ON study_log;
CREATE TRIGGER study_log_before_insert
  BEFORE INSERT ON study_log
  FOR EACH ROW EXECUTE FUNCTION public.study_log_before_insert();

ALTER TABLE study_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "study_log: select all authenticated" ON study_log;
CREATE POLICY "study_log: select all authenticated"
  ON study_log FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "study_log: insert own rows" ON study_log;
CREATE POLICY "study_log: insert own rows"
  ON study_log FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

-- No UPDATE / DELETE policies: RLS denies both. Also drop the table privileges
-- (Supabase grants everything to the API roles by default) as a second layer.
REVOKE ALL ON study_log FROM anon;
REVOKE UPDATE, DELETE, TRUNCATE ON study_log FROM authenticated;

-- Days that have log entries, newest first. p_user_id NULL = everybody.
-- SECURITY INVOKER: RLS applies (every authenticated user can read every row anyway).
CREATE OR REPLACE FUNCTION public.study_log_days(p_user_id uuid DEFAULT NULL)
RETURNS TABLE (
  log_date date,
  word_count bigint,
  new_count bigint,
  review_count bigint
)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT
    l.log_date,
    count(*) AS word_count,
    count(*) FILTER (WHERE l.label = 'new') AS new_count,
    count(*) FILTER (WHERE l.label = 'review') AS review_count
  FROM study_log l
  WHERE p_user_id IS NULL OR l.user_id = p_user_id
  GROUP BY l.log_date
  ORDER BY l.log_date DESC;
$$;

REVOKE ALL ON FUNCTION public.study_log_days(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.study_log_days(uuid) TO authenticated;

-- Users that have at least one log entry (for the "pick a user" filter).
-- Returns id + a display name only (the part of the email before "@"), never the full
-- email, matching how decks show the sharer. SECURITY DEFINER so the filter can list other
-- users without widening the profiles SELECT policy; all names are schema-qualified and
-- search_path is pinned.
CREATE OR REPLACE FUNCTION public.study_log_users()
RETURNS TABLE (
  user_id uuid,
  display_name text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p.id, COALESCE(NULLIF(split_part(p.email, '@', 1), ''), 'user')
  FROM public.profiles p
  WHERE auth.uid() IS NOT NULL
    AND EXISTS (SELECT 1 FROM public.study_log l WHERE l.user_id = p.id)
  ORDER BY 2, p.id;
$$;

REVOKE ALL ON FUNCTION public.study_log_users() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.study_log_users() TO authenticated;

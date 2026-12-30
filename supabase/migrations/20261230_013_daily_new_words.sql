-- Migration: 20261230_013
-- Task: each learner chooses the number of new words per day, per deck
-- Date: 2026-12-30
-- Apply on Supabase SQL Editor (owner). Incremental on existing DB. NOT applied automatically.
-- Additive only: one new table, its trigger and policies, and one read function.
--
-- Rules:
--   * A user reads and writes only their own rows. Nobody deletes a row through the API, because
--     deleting would bring the default back at once.
--   * A saved number applies from the next Europe/Helsinki day. saved_at and the number it
--     replaces are set by a trigger from the server clock, never taken from the client.
--   * A user with no row has 7.

CREATE TABLE IF NOT EXISTS deck_new_word_settings (
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  deck_id uuid NOT NULL REFERENCES decks(id) ON DELETE CASCADE,
  -- The number last saved.
  words_per_day integer NOT NULL DEFAULT 7 CHECK (words_per_day BETWEEN 1 AND 20),
  -- The number that still applies on the Helsinki day of saved_at (set by trigger).
  previous_words_per_day integer NOT NULL DEFAULT 7
    CHECK (previous_words_per_day BETWEEN 1 AND 20),
  saved_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, deck_id)
);

CREATE OR REPLACE FUNCTION public.deck_new_word_settings_before_write()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.previous_words_per_day := 7;
  ELSE
    -- Moving a row to another deck would bring the default back at once.
    NEW.user_id := OLD.user_id;
    NEW.deck_id := OLD.deck_id;
    -- First save of a new day: yesterday's last number is the one in force today. Later saves
    -- on the same day keep it.
    IF (OLD.saved_at AT TIME ZONE 'Europe/Helsinki')::date
       < (now() AT TIME ZONE 'Europe/Helsinki')::date THEN
      NEW.previous_words_per_day := OLD.words_per_day;
    ELSE
      NEW.previous_words_per_day := OLD.previous_words_per_day;
    END IF;
  END IF;
  NEW.saved_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS deck_new_word_settings_before_write ON deck_new_word_settings;
CREATE TRIGGER deck_new_word_settings_before_write
  BEFORE INSERT OR UPDATE ON deck_new_word_settings
  FOR EACH ROW EXECUTE FUNCTION public.deck_new_word_settings_before_write();

ALTER TABLE deck_new_word_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "deck_new_word_settings: select own rows" ON deck_new_word_settings;
CREATE POLICY "deck_new_word_settings: select own rows"
  ON deck_new_word_settings FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "deck_new_word_settings: insert own rows" ON deck_new_word_settings;
CREATE POLICY "deck_new_word_settings: insert own rows"
  ON deck_new_word_settings FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    -- Only a deck the caller can see (decks RLS applies to this subquery).
    AND EXISTS (SELECT 1 FROM decks WHERE decks.id = deck_new_word_settings.deck_id)
  );

DROP POLICY IF EXISTS "deck_new_word_settings: update own rows" ON deck_new_word_settings;
CREATE POLICY "deck_new_word_settings: update own rows"
  ON deck_new_word_settings FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

REVOKE ALL ON deck_new_word_settings FROM anon;
REVOKE DELETE, TRUNCATE ON deck_new_word_settings FROM authenticated;

-- The caller's numbers: the one in force today and the one in force from tomorrow. "Today" is the
-- server's Helsinki date, so a wrong device clock cannot bring a saved number forward.
CREATE OR REPLACE FUNCTION public.my_new_word_limits()
RETURNS TABLE (
  deck_id uuid,
  today_words integer,
  next_words integer
)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT
    s.deck_id,
    CASE
      WHEN (s.saved_at AT TIME ZONE 'Europe/Helsinki')::date
           < (now() AT TIME ZONE 'Europe/Helsinki')::date
      THEN s.words_per_day
      ELSE s.previous_words_per_day
    END,
    s.words_per_day
  FROM deck_new_word_settings s
  WHERE s.user_id = auth.uid();
$$;

REVOKE ALL ON FUNCTION public.my_new_word_limits() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_new_word_limits() TO authenticated;

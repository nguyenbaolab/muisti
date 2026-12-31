-- Muisti schema — full DDL (source of truth for fresh project setup)
-- Version: 0.6.0
-- Updated: 2026-12-30
-- Apply entire file on a fresh Supabase project.
-- For incremental updates on existing DB, use supabase/migrations/.

-- bảng profiles (email đồng bộ từ auth.users; admin + quota Task 5; super admin 011)
CREATE TABLE profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  is_admin boolean NOT NULL DEFAULT false,
  is_super_admin boolean NOT NULL DEFAULT false,
  daily_exercise_quota int NOT NULL DEFAULT 10 CHECK (daily_exercise_quota >= 0)
);

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;

-- Avoid infinite recursion: policy on profiles must not SELECT profiles under RLS.
-- SECURITY DEFINER reads is_admin / is_super_admin bypassing RLS.
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT is_admin FROM public.profiles WHERE id = auth.uid()),
    false
  );
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT is_super_admin FROM public.profiles WHERE id = auth.uid()),
    false
  );
$$;

REVOKE ALL ON FUNCTION public.is_super_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_super_admin() TO authenticated;

CREATE POLICY "profiles: super admin update any row"
  ON profiles FOR UPDATE
  TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

CREATE FUNCTION public.handle_new_user()
RETURNS trigger AS $$
BEGIN
  INSERT INTO public.profiles (id, email)
  VALUES (NEW.id, NEW.email);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

INSERT INTO public.profiles (id, email)
SELECT id, email FROM auth.users
ON CONFLICT (id) DO NOTHING;

-- SAU KHI APPLY (project mới): chủ dự án tự set tài khoản của mình bằng SQL tay (chạy riêng):
-- UPDATE profiles SET is_super_admin = true, is_admin = true WHERE email = '<email-cua-ban>';
-- Chốt: 1 super admin duy nhất. is_admin = true để lọt policy SELECT/admin-list.

-- bảng decks
CREATE TABLE decks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  meaning_language text NOT NULL CHECK (meaning_language IN ('en', 'vi')),
  description text,
  visibility text NOT NULL DEFAULT 'private' CHECK (visibility IN ('public', 'private')),
  active_pool_size integer NOT NULL DEFAULT 20 CHECK (active_pool_size BETWEEN 10 AND 30),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE decks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "decks: select public or own"
  ON decks FOR SELECT
  TO authenticated
  USING (visibility = 'public' OR owner_id = auth.uid());

-- SELECT: own row, any admin (list), or owner of a public deck (sharer name on Decks/Preview).
-- It is on profiles but sits here: CREATE POLICY needs decks to exist already.
CREATE POLICY "profiles: select own, admin, or public deck owner"
  ON profiles FOR SELECT
  TO authenticated
  USING (
    id = auth.uid()
    OR public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.decks
      WHERE decks.owner_id = profiles.id
        AND decks.visibility = 'public'
    )
  );

CREATE POLICY "decks: insert own"
  ON decks FOR INSERT
  TO authenticated
  WITH CHECK (owner_id = auth.uid());

CREATE POLICY "decks: update own"
  ON decks FOR UPDATE
  TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

CREATE POLICY "decks: delete own"
  ON decks FOR DELETE
  TO authenticated
  USING (owner_id = auth.uid());

-- bảng vocab_items
CREATE TABLE vocab_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deck_id uuid NOT NULL REFERENCES decks(id) ON DELETE CASCADE,
  finnish_word text NOT NULL,
  translation text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE vocab_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "vocab_items: select if deck visible"
  ON vocab_items FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM decks
      WHERE decks.id = vocab_items.deck_id
        AND (decks.visibility = 'public' OR decks.owner_id = auth.uid())
    )
  );

CREATE POLICY "vocab_items: insert if deck owner"
  ON vocab_items FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM decks
      WHERE decks.id = vocab_items.deck_id
        AND decks.owner_id = auth.uid()
    )
  );

CREATE POLICY "vocab_items: update if deck owner"
  ON vocab_items FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM decks
      WHERE decks.id = vocab_items.deck_id
        AND decks.owner_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM decks
      WHERE decks.id = vocab_items.deck_id
        AND decks.owner_id = auth.uid()
    )
  );

CREATE POLICY "vocab_items: delete if deck owner"
  ON vocab_items FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM decks
      WHERE decks.id = vocab_items.deck_id
        AND decks.owner_id = auth.uid()
    )
  );

-- bảng user_vocab_progress
CREATE TABLE user_vocab_progress (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  vocab_item_id uuid NOT NULL REFERENCES vocab_items(id) ON DELETE CASCADE,
  ease_factor float NOT NULL DEFAULT 2.5,
  interval_days int NOT NULL DEFAULT 0,
  due_date date NOT NULL DEFAULT current_date,
  review_count int NOT NULL DEFAULT 0,
  last_reviewed_at timestamptz,
  CONSTRAINT user_vocab_progress_unique UNIQUE (user_id, vocab_item_id)
);

ALTER TABLE user_vocab_progress ENABLE ROW LEVEL SECURITY;

CREATE POLICY "user_vocab_progress: select own rows"
  ON user_vocab_progress FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "user_vocab_progress: insert own rows"
  ON user_vocab_progress FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "user_vocab_progress: update own rows"
  ON user_vocab_progress FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "user_vocab_progress: delete own rows"
  ON user_vocab_progress FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());

-- bảng exercise_quota_usage (Task 5 — daily Claude generation quota)
CREATE TABLE exercise_quota_usage (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  usage_date date NOT NULL DEFAULT current_date,
  generations_used int NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, usage_date)
);

ALTER TABLE exercise_quota_usage ENABLE ROW LEVEL SECURITY;

CREATE POLICY "exercise_quota_usage: select own rows"
  ON exercise_quota_usage FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "exercise_quota_usage: insert own rows"
  ON exercise_quota_usage FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "exercise_quota_usage: update own rows"
  ON exercise_quota_usage FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- bảng generated_exercises (Task 5 — Level 2 fill_blank / mcq; content jsonb)
CREATE TABLE generated_exercises (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vocab_item_id uuid NOT NULL REFERENCES vocab_items(id) ON DELETE CASCADE,
  exercise_type text NOT NULL CHECK (exercise_type IN ('fill_blank', 'mcq')),
  content jsonb NOT NULL,
  times_shown int NOT NULL DEFAULT 0,
  cooldown_until date,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE generated_exercises ENABLE ROW LEVEL SECURITY;

CREATE POLICY "generated_exercises: select if deck visible"
  ON generated_exercises FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM vocab_items
      JOIN decks ON decks.id = vocab_items.deck_id
      WHERE vocab_items.id = generated_exercises.vocab_item_id
        AND (decks.visibility = 'public' OR decks.owner_id = auth.uid())
    )
  );

CREATE POLICY "generated_exercises: insert if deck owner"
  ON generated_exercises FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM vocab_items
      JOIN decks ON decks.id = vocab_items.deck_id
      WHERE vocab_items.id = generated_exercises.vocab_item_id
        AND decks.owner_id = auth.uid()
    )
  );

CREATE POLICY "generated_exercises: update if deck owner"
  ON generated_exercises FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM vocab_items
      JOIN decks ON decks.id = vocab_items.deck_id
      WHERE vocab_items.id = generated_exercises.vocab_item_id
        AND decks.owner_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM vocab_items
      JOIN decks ON decks.id = vocab_items.deck_id
      WHERE vocab_items.id = generated_exercises.vocab_item_id
        AND decks.owner_id = auth.uid()
    )
  );

CREATE INDEX ON generated_exercises (vocab_item_id, exercise_type, times_shown);


-- bảng study_log (migration 012 — study log "Nhật ký học"; same SQL as 20261219_012_study_log.sql)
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

-- table deck_new_word_settings (migration 013 — each learner's new words per day, per deck; same SQL
-- as 20261230_013_daily_new_words.sql)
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

-- New words a day: when a saved number takes force, range and RLS (migration 20261230_013).
--
-- Run on a DISPOSABLE local Postgres only (never on a Supabase project). Order:
--   createdb muisti_test
--   psql -v ON_ERROR_STOP=1 -d muisti_test -f supabase/tests/local_stubs.sql
--   for f in supabase/migrations/*.sql; do psql -v ON_ERROR_STOP=1 -d muisti_test -f "$f"; done
--   psql -v ON_ERROR_STOP=1 -d muisti_test -f supabase/tests/daily_new_words.sql
-- Every check RAISEs on failure; a clean run ends with "daily new words checks passed".
-- The script runs in a transaction and rolls back, so it leaves no data behind.

BEGIN;

-- A clock the test can set: the two functions under test resolve now() here first.
CREATE SCHEMA testclock;
CREATE FUNCTION testclock.now() RETURNS timestamptz
LANGUAGE sql STABLE
AS $$ SELECT current_setting('test.now')::timestamptz $$;
GRANT USAGE ON SCHEMA testclock TO authenticated;
ALTER FUNCTION public.deck_new_word_settings_before_write()
  SET search_path = testclock, pg_catalog, public;
ALTER FUNCTION public.my_new_word_limits() SET search_path = testclock, pg_catalog, public;

-- The database session's own zone must not matter.
SET LOCAL TimeZone = 'America/Los_Angeles';

INSERT INTO auth.users (id, email) VALUES
  ('00000000-0000-0000-0000-00000000000a', 'alice@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'bob@example.test');

INSERT INTO decks (id, owner_id, name, meaning_language, visibility) VALUES
  ('d0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'Alice public', 'en', 'public'),
  ('d0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000000a', 'Alice private', 'en', 'private');

-- What the app does: PostgREST upsert of the three columns.
CREATE FUNCTION pg_temp.save(p_at text, p_words int, p_deck uuid DEFAULT 'd0000000-0000-0000-0000-00000000000a')
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('test.now', p_at, true);
  INSERT INTO deck_new_word_settings (user_id, deck_id, words_per_day)
  VALUES (auth.uid(), p_deck, p_words)
  ON CONFLICT (user_id, deck_id) DO UPDATE
    SET user_id = EXCLUDED.user_id, deck_id = EXCLUDED.deck_id, words_per_day = EXCLUDED.words_per_day;
END $$;

CREATE FUNCTION pg_temp.expect(p_at text, p_today int, p_next int, p_label text)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE r record;
BEGIN
  PERFORM set_config('test.now', p_at, true);
  SELECT * INTO r FROM my_new_word_limits()
  WHERE deck_id = 'd0000000-0000-0000-0000-00000000000a';
  IF r.today_words IS DISTINCT FROM p_today OR r.next_words IS DISTINCT FROM p_next THEN
    RAISE EXCEPTION '%: at % expected today %, next %; got %, %',
      p_label, p_at, p_today, p_next, r.today_words, r.next_words;
  END IF;
END $$;

-- ---------------------------------------------------------------- alice
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);

-- Winter (UTC+2).
SELECT pg_temp.save('2027-01-10 12:00:00+02', 10);
SELECT pg_temp.expect('2027-01-10 12:00:00+02', 7, 10, 'first save');
SELECT pg_temp.expect('2027-01-10 23:59:59+02', 7, 10, 'just before midnight');
SELECT pg_temp.expect('2027-01-11 00:00:00+02', 10, 10, 'at midnight');

-- Several saves on one day: today stays, the last one is tomorrow's.
SELECT pg_temp.save('2027-01-11 00:00:01+02', 15);
SELECT pg_temp.save('2027-01-11 09:00:00+02', 20);
SELECT pg_temp.save('2027-01-11 23:59:59+02', 3);
SELECT pg_temp.expect('2027-01-11 23:59:59+02', 10, 3, 'three saves in a day');
SELECT pg_temp.expect('2027-01-12 00:00:00+02', 3, 3, 'the last of them applies');

-- A save just after midnight waits for the next one. UTC is still on the previous date here.
SELECT pg_temp.save('2027-01-12 22:30:00+00', 12);
SELECT pg_temp.expect('2027-01-13 21:59:59+00', 3, 12, 'saved after Helsinki midnight');
SELECT pg_temp.expect('2027-01-13 22:00:00+00', 12, 12, 'applies at the next Helsinki midnight');

-- Days without a save in between.
SELECT pg_temp.save('2027-02-20 10:00:00+02', 5);
SELECT pg_temp.expect('2027-02-20 10:00:00+02', 12, 5, 'after a long gap');

-- Summer time starts on 28 March 2027: that day is 23 hours long.
SELECT pg_temp.save('2027-03-28 00:30:00+02', 9);
SELECT pg_temp.expect('2027-03-28 23:59:59+03', 5, 9, 'day summer time starts');
SELECT pg_temp.expect('2027-03-28 21:00:00+00', 9, 9, 'midnight in summer time is 21:00 UTC');

-- Summer time ends on 31 October 2027: that day is 25 hours long.
SELECT pg_temp.save('2027-10-30 23:59:59+03', 14);
SELECT pg_temp.expect('2027-10-30 20:59:59+00', 9, 14, 'before midnight, summer time');
SELECT pg_temp.expect('2027-10-30 21:00:00+00', 14, 14, 'midnight, summer time');
SELECT pg_temp.save('2027-10-31 03:30:00+03', 2);
SELECT pg_temp.save('2027-10-31 03:30:00+02', 4);
SELECT pg_temp.expect('2027-10-31 21:59:59+00', 14, 4, 'the repeated hour is still one day');
SELECT pg_temp.expect('2027-10-31 22:00:00+00', 4, 4, 'midnight in winter time is 22:00 UTC');

-- The client cannot choose when it saved or what applies today.
SELECT set_config('test.now', '2027-11-05 12:00:00+02', true);
UPDATE deck_new_word_settings
SET words_per_day = 18, previous_words_per_day = 20, saved_at = '2000-01-01';
SELECT pg_temp.expect('2027-11-05 12:00:00+02', 4, 18, 'forged update');
DO $$
BEGIN
  IF (SELECT saved_at FROM deck_new_word_settings) <> '2027-11-05 12:00:00+02'::timestamptz THEN
    RAISE EXCEPTION 'saved_at was taken from the client';
  END IF;
END $$;
INSERT INTO deck_new_word_settings (user_id, deck_id, words_per_day, previous_words_per_day, saved_at)
VALUES (auth.uid(), 'd0000000-0000-0000-0000-0000000000a1', 18, 20, '2000-01-01');
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM my_new_word_limits()
    WHERE deck_id = 'd0000000-0000-0000-0000-0000000000a1' AND today_words = 7 AND next_words = 18
  ) THEN
    RAISE EXCEPTION 'forged insert applied at once';
  END IF;
END $$;

-- A row cannot be moved away to bring the default back.
UPDATE deck_new_word_settings SET deck_id = 'd0000000-0000-0000-0000-0000000000a1'
WHERE deck_id = 'd0000000-0000-0000-0000-00000000000a';
SELECT pg_temp.expect('2027-11-05 12:00:00+02', 4, 18, 'moved row');

-- Range.
DO $$
DECLARE n int;
BEGIN
  FOREACH n IN ARRAY ARRAY[0, -1, 21, 100] LOOP
    BEGIN
      PERFORM pg_temp.save('2027-11-05 12:00:00+02', n);
      RAISE EXCEPTION 'accepted %', n;
    EXCEPTION WHEN check_violation THEN NULL;
    END;
  END LOOP;
  BEGIN
    PERFORM pg_temp.save('2027-11-05 12:00:00+02', NULL);
    RAISE EXCEPTION 'accepted null';
  EXCEPTION WHEN not_null_violation THEN NULL;
  END;
END $$;
SELECT pg_temp.save('2027-11-05 12:00:00+02', 1);
SELECT pg_temp.save('2027-11-05 12:00:00+02', 20);

-- No delete.
DO $$
BEGIN
  DELETE FROM deck_new_word_settings;
  RAISE EXCEPTION 'delete allowed';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $$;

-- ---------------------------------------------------------------- bob, on the same public deck
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', true);

DO $$
DECLARE n int;
BEGIN
  IF EXISTS (SELECT 1 FROM deck_new_word_settings) THEN
    RAISE EXCEPTION 'bob sees another user''s rows';
  END IF;
  IF EXISTS (SELECT 1 FROM my_new_word_limits()) THEN
    RAISE EXCEPTION 'bob gets another user''s numbers';
  END IF;
  UPDATE deck_new_word_settings SET words_per_day = 1;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN
    RAISE EXCEPTION 'bob updated another user''s row';
  END IF;
  BEGIN
    INSERT INTO deck_new_word_settings (user_id, deck_id, words_per_day)
    VALUES ('00000000-0000-0000-0000-00000000000a', 'd0000000-0000-0000-0000-00000000000a', 1);
    RAISE EXCEPTION 'bob wrote a row for alice';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM pg_temp.save('2027-11-05 12:00:00+02', 5, 'd0000000-0000-0000-0000-0000000000a1');
    RAISE EXCEPTION 'bob saved for a deck he cannot see';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;

SELECT pg_temp.save('2027-11-05 12:00:00+02', 2);
SELECT pg_temp.expect('2027-11-06 00:00:00+02', 2, 2, 'bob has his own number');

SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
SELECT pg_temp.expect('2027-11-06 00:00:00+02', 20, 20, 'alice keeps hers');

-- ---------------------------------------------------------------- anon and cascade
SET ROLE anon;
DO $$
BEGIN
  PERFORM 1 FROM deck_new_word_settings;
  RAISE EXCEPTION 'anon can read';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $$;

RESET ROLE;
DELETE FROM decks WHERE id = 'd0000000-0000-0000-0000-00000000000a';
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM deck_new_word_settings WHERE deck_id = 'd0000000-0000-0000-0000-00000000000a'
  ) THEN
    RAISE EXCEPTION 'rows outlive their deck';
  END IF;
  RAISE NOTICE 'daily new words checks passed';
END $$;

ROLLBACK;

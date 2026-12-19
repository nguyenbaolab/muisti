-- Study log: RLS, trigger and RPC checks (migration 20261219_012).
--
-- Run on a DISPOSABLE local Postgres only (never on a Supabase project). Order:
--   createdb muisti_test
--   psql -v ON_ERROR_STOP=1 -d muisti_test -f supabase/tests/local_stubs.sql
--   for f in supabase/migrations/*.sql; do psql -v ON_ERROR_STOP=1 -d muisti_test -f "$f"; done
--   psql -v ON_ERROR_STOP=1 -d muisti_test -f supabase/tests/study_log_rls.sql
-- Every check RAISEs on failure; a clean run ends with "study_log checks passed".
-- The script runs in a transaction and rolls back, so it leaves no data behind.

BEGIN;

-- Fixtures (as superuser): alice owns a public + a private deck, bob owns one public deck.
INSERT INTO auth.users (id, email) VALUES
  ('00000000-0000-0000-0000-00000000000a', 'alice@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'bob@example.test'),
  ('00000000-0000-0000-0000-00000000000c', 'carol@example.test');

INSERT INTO decks (id, owner_id, name, meaning_language, visibility) VALUES
  ('d0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'Alice public', 'en', 'public'),
  ('d0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000000a', 'Alice private', 'en', 'private'),
  ('d0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'Bob public', 'en', 'public');

INSERT INTO vocab_items (id, deck_id, finnish_word, translation) VALUES
  ('f0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-00000000000a', 'talo', 'house'),
  ('f0000000-0000-0000-0000-000000000002', 'd0000000-0000-0000-0000-0000000000a1', 'salainen', 'secret'),
  ('f0000000-0000-0000-0000-000000000003', 'd0000000-0000-0000-0000-00000000000b', 'kissa', 'cat');

-- ---------------------------------------------------------------- alice
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);

-- Own insert works; client sends only vocab_item_id + label, user_id defaults to auth.uid().
INSERT INTO study_log (vocab_item_id, label)
VALUES ('f0000000-0000-0000-0000-000000000001', 'new');
INSERT INTO study_log (vocab_item_id, label)
VALUES ('f0000000-0000-0000-0000-000000000002', 'review');

DO $$
DECLARE r study_log;
BEGIN
  SELECT * INTO r FROM study_log WHERE vocab_item_id = 'f0000000-0000-0000-0000-000000000001';
  IF r.user_id <> '00000000-0000-0000-0000-00000000000a' THEN RAISE EXCEPTION 'user_id not defaulted to auth.uid()'; END IF;
  IF r.finnish_word <> 'talo' OR r.translation <> 'house' OR r.deck_name <> 'Alice public' THEN
    RAISE EXCEPTION 'snapshot columns not filled from vocab_items/decks: %', r;
  END IF;
  IF r.deck_id <> 'd0000000-0000-0000-0000-00000000000a' THEN RAISE EXCEPTION 'deck_id not filled'; END IF;
  IF r.log_date <> (now() AT TIME ZONE 'Europe/Helsinki')::date THEN RAISE EXCEPTION 'log_date is not the Helsinki day'; END IF;
END $$;

-- Client-supplied snapshot / date values are overwritten by the trigger.
INSERT INTO study_log (vocab_item_id, label, finnish_word, translation, deck_name, log_date, created_at)
VALUES ('f0000000-0000-0000-0000-000000000001', 'review', 'FAKE', 'FAKE', 'FAKE', '2000-01-01', '2000-01-01')
ON CONFLICT (user_id, vocab_item_id, log_date) DO NOTHING;

DO $$
BEGIN
  IF (SELECT count(*) FROM study_log WHERE finnish_word = 'FAKE' OR log_date = '2000-01-01') <> 0 THEN
    RAISE EXCEPTION 'client-supplied snapshot/date was trusted';
  END IF;
  -- Same card, same day: the duplicate was ignored and the first label ('new') is kept.
  IF (SELECT count(*) FROM study_log WHERE vocab_item_id = 'f0000000-0000-0000-0000-000000000001') <> 1 THEN
    RAISE EXCEPTION 'duplicate same-day row was inserted';
  END IF;
  IF (SELECT label FROM study_log WHERE vocab_item_id = 'f0000000-0000-0000-0000-000000000001') <> 'new' THEN
    RAISE EXCEPTION 'first label of the day was not kept';
  END IF;
END $$;

-- Plain duplicate insert violates the unique constraint (client treats 23505 as success).
DO $$
BEGIN
  INSERT INTO study_log (vocab_item_id, label) VALUES ('f0000000-0000-0000-0000-000000000001', 'review');
  RAISE EXCEPTION 'duplicate insert should have failed';
EXCEPTION WHEN unique_violation THEN NULL;
END $$;

-- Cannot log as somebody else.
DO $$
BEGIN
  INSERT INTO study_log (user_id, vocab_item_id, label)
  VALUES ('00000000-0000-0000-0000-00000000000b', 'f0000000-0000-0000-0000-000000000003', 'new');
  RAISE EXCEPTION 'inserting a row for another user should have failed';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $$;

-- Invalid label, unknown card and missing card are rejected.
DO $$
BEGIN
  INSERT INTO study_log (vocab_item_id, label) VALUES ('f0000000-0000-0000-0000-000000000003', 'wrong');
  RAISE EXCEPTION 'invalid label should have failed';
EXCEPTION WHEN check_violation THEN NULL;
END $$;

DO $$
BEGIN
  INSERT INTO study_log (vocab_item_id, label) VALUES ('f0000000-0000-0000-0000-0000000000ff', 'new');
  RAISE EXCEPTION 'unknown vocab item should have failed';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $$;

DO $$
BEGIN
  INSERT INTO study_log (label) VALUES ('new');
  RAISE EXCEPTION 'missing vocab item should have failed';
EXCEPTION WHEN not_null_violation THEN NULL;
END $$;

-- ---------------------------------------------------------------- bob
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);

-- Bob can log a card from alice's PUBLIC deck, but not from her private deck.
INSERT INTO study_log (vocab_item_id, label)
VALUES ('f0000000-0000-0000-0000-000000000001', 'new');
INSERT INTO study_log (vocab_item_id, label)
VALUES ('f0000000-0000-0000-0000-000000000003', 'review');

DO $$
BEGIN
  INSERT INTO study_log (vocab_item_id, label) VALUES ('f0000000-0000-0000-0000-000000000002', 'new');
  RAISE EXCEPTION 'logging a card from another user''s private deck should have failed';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $$;

-- Bob reads everybody's log (alice 2 rows + bob 2 rows), including words from alice's private deck.
DO $$
BEGIN
  IF (SELECT count(*) FROM study_log) <> 4 THEN RAISE EXCEPTION 'bob should read all 4 rows, got %', (SELECT count(*) FROM study_log); END IF;
  IF (SELECT count(*) FROM study_log WHERE finnish_word = 'salainen') <> 1 THEN
    RAISE EXCEPTION 'private-deck word from alice should be readable in the log';
  END IF;
END $$;

-- Bob cannot update or delete alice's rows (nor his own: the log is append-only).
DO $$
BEGIN
  UPDATE study_log SET label = 'review' WHERE user_id = '00000000-0000-0000-0000-00000000000a';
  RAISE EXCEPTION 'update should have been denied';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $$;

DO $$
BEGIN
  DELETE FROM study_log WHERE user_id = '00000000-0000-0000-0000-00000000000a';
  RAISE EXCEPTION 'delete should have been denied';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $$;

-- RPCs.
DO $$
DECLARE d record;
BEGIN
  SELECT * INTO d FROM study_log_days(NULL);
  IF d.word_count <> 4 OR d.new_count <> 2 OR d.review_count <> 2 THEN RAISE EXCEPTION 'study_log_days(all) wrong: %', d; END IF;
  SELECT * INTO d FROM study_log_days('00000000-0000-0000-0000-00000000000a');
  IF d.word_count <> 2 OR d.new_count <> 1 OR d.review_count <> 1 THEN RAISE EXCEPTION 'study_log_days(alice) wrong: %', d; END IF;
  IF (SELECT count(*) FROM study_log_days('00000000-0000-0000-0000-00000000000c')) <> 0 THEN
    RAISE EXCEPTION 'carol has no log; expected no days';
  END IF;
  -- Only users with logs are listed (carol is not), including users bob cannot otherwise see.
  -- Only the part before "@" is returned, never the full email.
  IF (SELECT array_agg(display_name ORDER BY display_name) FROM study_log_users()) <> ARRAY['alice', 'bob'] THEN
    RAISE EXCEPTION 'study_log_users wrong: %', (SELECT array_agg(display_name) FROM study_log_users());
  END IF;
  IF 'email' = ANY (SELECT unnest(proargnames) FROM pg_proc WHERE proname = 'study_log_users') THEN
    RAISE EXCEPTION 'study_log_users must not expose email';
  END IF;
END $$;

-- ---------------------------------------------------------------- carol (no logs yet) can read too
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
DO $$
BEGIN
  IF (SELECT count(*) FROM study_log) <> 4 THEN RAISE EXCEPTION 'carol should read all rows'; END IF;
END $$;

-- ---------------------------------------------------------------- anon: no access at all
RESET ROLE;
SET ROLE anon;
DO $$
BEGIN
  PERFORM count(*) FROM study_log;
  RAISE EXCEPTION 'anon select should have been denied';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $$;
DO $$
BEGIN
  PERFORM * FROM study_log_users();
  RAISE EXCEPTION 'anon rpc should have been denied';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $$;
RESET ROLE;

-- ---------------------------------------------------------------- history survives deleting a card/deck
DELETE FROM decks WHERE id = 'd0000000-0000-0000-0000-00000000000a';
DO $$
BEGIN
  IF (SELECT count(*) FROM study_log WHERE finnish_word = 'talo' AND vocab_item_id IS NULL AND deck_id IS NULL AND deck_name = 'Alice public') <> 2 THEN
    RAISE EXCEPTION 'log rows should survive deck deletion with snapshots intact';
  END IF;
END $$;

SELECT 'study_log checks passed' AS result;
ROLLBACK;

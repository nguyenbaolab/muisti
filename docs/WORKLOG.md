# WORKLOG

Nhật ký thay đổi có ý nghĩa. Entry mới ở **đầu file** (sau tiêu đề và dòng kẻ). Đọc từ trên xuống = mới nhất → cũ nhất.

---

## English interface with a VI/EN switch
**Date:** 2027-01-02
**Status:** Done in code, not deployed

- All interface text, aria-labels and messages are in `src/i18n/` (`vi.ts`, `en.ts`); no library. User data (words, meanings, deck names) is not translated.
- The VI/EN button sits next to the theme button (and top right on the sign-in page). The choice is saved in `localStorage` (`muisti-lang`); the first visit follows the browser language.
- Dates and numbers follow the chosen language, so the study log now shows 18/12/2026 (Vietnamese) or 18 Dec 2026 (English) instead of 2026-12-18.
- Exercise errors are worded from their error code; the Worker `detail` text (Vietnamese) is no longer shown.
- Status values of a word are now `notStarted` / `learning` / `mastered`, translated when shown.

---

## Six small fixes
**Date:** 2026-12-31
**Status:** Done in code, not deployed

- Deck pages: a long unbroken string (a URL) in the description or sharer name wraps instead of scrolling the page sideways on a phone.
- Deleting words: a lost answer no longer reads as «Không xóa được». The deck is read again; words that are gone count as deleted, and if it cannot be read the page says it does not know.
- Edit deck: the hint under «Số từ mới mỗi ngày» states the number just chosen, marked as not saved.
- /decks: the «không lưu được số» warning goes once that deck has a saved number.
- Tests for the two filters that pick today's new words in a review session.
- `supabase/schema.sql` applies on an empty database (the `profiles` select policy now follows `decks`). No migration.

---

## Four fixes after the review of the daily-number change
**Date:** 2026-12-30
**Status:** Done in code, not deployed

- Deck pages: a long name is no longer squeezed by the header buttons; below 640px they sit under the name.
- Review: if the daily number cannot be read, due words are reviewed, no new words are added, and a notice offers «Thử lại».
- Create and edit deck forms have «Số từ mới mỗi ngày» (1–20). A failed save after creating never leads to a second deck.
- A deck session keeps places for today's new words, then takes the longest overdue.
- No migration and no change to `srs.ts`.
- Not changed: «Tiến độ học» still shows an error when the daily number cannot be read.
- Tests: `deckHeader.ui`, `deckSession`, `reviewSession.ui`, `deckFormNewWords.ui`, `enrollNewWords.limits`. Checks: `npm test`, `npm run lint`, `npm run build`.

---

## Own number of new words a day; due limit 30
**Date:** 2026-12-30
**Status:** Done in code; migration `20261230_013_daily_new_words.sql` not yet run

- Each of your decks on `/decks` has «Số từ mới mỗi ngày» (1–20, default 7). A change applies from the next Helsinki day and the row says both numbers.
- New words now stop only above 30 due words (was 20). The deck page and review screens say when the backlog or the pool holds new words back.
- The home page forecast uses tomorrow's number.
- Needs the migration: until it is run everyone has 7 and saving fails with a message.
- Tests: `dailyNewWords`, `dailyNewWords.ui`, `newWords`, `enrollNewWords`, `learningProgress`; `supabase/tests/daily_new_words.sql` on a local Postgres. Checks: `npm test`, `npm run lint`, `npm run build`.

---

## Delete words from a deck
**Date:** 2026-12-30
**Status:** Done

- On `/decks/:id` each word has «Xóa» beside «Sửa», and «Chọn để xóa» picks many words to delete at once. Both ask first, naming the words (or how many), saying their learning progress goes too and cannot be restored, and, for a public deck, that other people lose them as well.
- Only the deck owner sees the page, and the existing RLS policy already limits `DELETE` on `vocab_items` to the owner. A delete the database refuses returns 0 rows without an error, so only returned ids count as deleted; the rest stay on screen with a message.
- Progress and generated exercises are removed by the existing cascades. Study log entries stay, with their word, meaning and deck. No database change.
- Known limit: a word first studied today no longer counts toward today's new-word cap once deleted, so one more new word can be added that day. The new-word rule was not changed.
- The deck header buttons now wrap on narrow screens instead of widening the page.
- Tests: `vocabCardDelete`, `deckWordDelete.ui`. Checks: `npm test`, `npm run lint`, `npm run build`.

---

## Study log: new words first, and practice today's new words
**Date:** 2026-12-30
**Status:** Done

- `/log` now opens on «Từ mới», with «Tất cả» and «Ôn lại» beside it, each with a count. This replaces the old new/review chips. Deck chips and search combine with it, and «Bỏ lọc» clears only those two.
- A day without new words says so and offers «Xem tất cả».
- «Luyện từ mới hôm nay (N)» practices the caller's own `new` entries of today (Helsinki) from every deck, through the existing file-practice path. A new word reviewed again the same day stays in it, because the log keeps the first label of the day.
- No database change. Tests: `studyLog`, `studyLogUi`, `studyLogPractice.ui`. Checks: `npm test`, `npm run lint`, `npm run build`.

---

## Three word levels, «Đã thuộc» at 21 days
**Date:** 2026-12-30
**Status:** Done

- «Đã nhớ» (7 days or more) added between «Đã học» and «Đã thuộc»; «Đã thuộc» moved from 30 to 21 days everywhere, through `src/lib/wordLevels.ts`.
- «Tiến độ học» shows the three levels per deck, three expected dates and an explanation in Vietnamese. No database change.
- Tests: `wordLevels`, `deckSimulation`, `learningProgress`, `learningProgressView.ui`, `reviewExtra.ui`. Checks: `npm test`, `npm run lint`, `npm run build`.

---

## New-word cap: simultaneous starts and other time zones (PR #12 review)
**Date:** 2026-12-30
**Status:** Done

- Two sessions starting at once could each add 7 words. New words are now taken in a fixed per-user order, so the second insert hits the unique constraint.
- A device outside Finland could add 14 in one Helsinki day. «New today» now also counts `new` study log entries, and dates unreviewed rows from the device date at the start of the Helsinki day.
- A deck paused for more than 28 days now says it was not studied lately; the forecast note states its full-session assumption.
- Tests: `enrollNewWords.limits.test.ts` (five failed before the fix). Checks: `npm test`, `npm run lint`, `npm run build`.

---

## New-word rule and study progress on the home page
**Date:** 2026-12-30
**Status:** Done

- A word now holds a pool slot only while `interval_days < 7`; at most 7 new words per deck per Helsinki day after the first batch; none while more than 20 words are due. `srs.ts`, the session cap and stored progress are unchanged.
- The home page has a «Tiến độ học» block with the signed-in user's totals, a weekly chart and per-deck expected finish dates. No database change.
- `scripts/simulate-new-words.ts` compares the old and new rules.
- Tests: `newWords`, `enrollNewWords`, `learningProgress`, `learningProgressData`, `learningProgressView.ui`. Checks: `npm test`, `npm run lint`, `npm run build`.

---

## Study log: fix practice tests, midnight dates, and jsdom engines
**Date:** 2026-12-27
**Status:** Done

- `npm test` now runs tsx with `--tsconfig tsconfig.app.json`, so JSX uses the automatic runtime. The unused `jsx` option on the root `tsconfig.json` is gone.
- After Helsinki midnight, practice follows the date written on the button. If the button still says "Luyện từ hôm nay", it follows the new day. A re-render, picking another day and coming back, or an empty new day still lets the old day be practiced. A click is not dropped if midnight passes while the words are loading.
- jsdom is 28.1.0, whose engines include the repo Node range (`>=22.12.0`). `src/types/jsdom.d.ts` stays in the test tsconfig and is excluded from the app tsconfig.
- Tests: `src/pages/studyLogPractice.ui.test.ts`, `src/lib/studyLogUi.test.ts`. Checks: `npm test`, `npm run lint`, `npx tsc --noEmit`, `npm run build`.

---

## Study log: lock past-day practice with page tests
**Date:** 2026-12-27
**Status:** Done

- Added jsdom page tests that render `/log` and `/practice-file` with a fake Supabase client. They catch the seven wiring bugs that source-only checks missed: own-word button visibility, cancelling an in-flight practice load, ignoring a stale request, sending the chosen date, the old-day button label, using the preset word list, and showing the empty-day message.
- If `/log` stays open across Helsinki midnight, "Luyện từ hôm nay" now practices the new day. An empty new day shows the same empty message as before.
- Older days now use the button label "Luyện từ ngày YYYY-MM-DD".
- Removed unused helpers `todayPracticeLocationState`, `listOwnTodayEntries`, and `listOwnTodayPracticeLines`.
- Tests: `src/pages/studyLogPractice.ui.test.ts`, `src/lib/studyLog.test.ts`, `src/lib/studyLogUi.test.ts`. Checks: `npm test`, `npm run lint`, `npx tsc --noEmit`, `npm run build`.

---

## Study log: practice words from a past day
**Date:** 2026-12-27
**Status:** Done

- `/log` now offers practice for any selected Helsinki day that has the signed-in user's own words. Today still uses "Luyện từ hôm nay"; an older day uses "Luyện từ ngày YYYY-MM-DD", matching the dates already shown on the page.
- The button reuses the existing file-practice path: it loads `listOwnPracticeLines(date)` and opens `/practice-file` with those lines. Session type, word-count limit, and "do not write the log" stay the same.
- Practice always uses the caller's own words, even when the page is showing everybody or another learner. A day with none of the caller's words has no button.
- Changing the day drops an in-flight practice fetch. The practice screen keys the session on the preset date and word list, so going back and picking another day, or reloading, does not keep the previous day's cards.
- Tests: `src/lib/studyLog.test.ts`, `src/lib/studyLogUi.test.ts`. Checks: `npm test`, `npm run lint`, `npx tsc --noEmit`, `npm run build`.

---

## Deck page: wrap Vietnamese meanings and keep UI in sync after a partial save
**Date:** 2026-12-22
**Status:** Done

- Card text wraps with `overflow-wrap: anywhere` so Vietnamese syllables stay intact. The Edit column width is set on the header cell, and the edit row uses `colSpan=3` plus a desktop-only empty cell.
- If the card write succeeds and retiring cached exercises fails, the page still shows the saved word and meaning, and reports that practice exercises were not refreshed.
- Tests: `src/lib/vocabCardEdit.test.ts`. Checks: `npm test`, `npm run lint`, `npx tsc --noEmit`, `npm run build`.

---

## Deck page: retire cached Level 2 exercises after a card edit
**Date:** 2026-12-22
**Status:** Done

- After a successful card save, owner UPDATE sets `generated_exercises.cooldown_until` to `9999-12-31` for that `vocab_item_id`. Existing RLS already allows that UPDATE; no schema change.
- Worker pool lookup already skips future cooldowns. Fallback now also skips retired rows, and bump keeps the retired cooldown so old prompts cannot come back.
- Esc during IME composition no longer cancels the draft. Failed save keeps focus in the form. Long words wrap so the Edit button stays on a 375px screen.
- Tests: `src/lib/vocabCardEdit.test.ts`. Checks: `npm test`, `npm run lint`, `npx tsc --noEmit`, `npm run build`.

---

## Deck page: edit a card in place
**Date:** 2026-12-22
**Status:** Done

- Owner can edit a card's Finnish word and meaning on `/decks/:id` without leaving the page. Save / Cancel, Enter / Esc. Empty fields and upload-style duplicates are rejected.
- The existing `vocab_items` row is updated in place, so `user_vocab_progress` stays attached to the same `vocab_item_id`. RLS already allows UPDATE only for the deck owner; a write that returns 0 rows is treated as an error and the typed draft is kept.
- No schema or migration change. Preview and `/decks/:id/edit` stay read-only for cards.
- Tests: `src/lib/vocabCardEdit.test.ts`. Checks: `npm test`, `npm run lint`, `npx tsc --noEmit`, `npm run build`.

---

## Deck pool-size note: start review session copy
**Date:** 2026-12-22
**Status:** Done

- Added the exact start-review note next to "Số từ học cùng lúc" on create/edit (`DeckForm`) and once on the personal `/decks` tab.
- Copy is shared from `DECK_START_REVIEW_POOL_HINT` in `src/lib/deckLimits.ts`. Review logic and the 20-word session cap are unchanged.
- Test: `src/lib/deckLimits.test.ts`. Checks: `npm test`, `npm run lint`, `npx tsc --noEmit`, `npm run build`.

---

## Study log UI: display names, all-users learner column, safer reloads
**Date:** 2026-12-19
**Status:** Done

- Merged `origin/muisti-study-log-data` (`d9ab363`). User filter now uses `display_name` and never shows a full email.
- All-users view shows who studied each word (`Me` for the current user).
- A failed reload keeps the previous user list. Entries are cleared as soon as the filter or date changes.

---

## Study log UI: daily word list and practice today's words
**Date:** 2026-12-19
**Status:** Done

- Added `/log` (`StudyLogPage`): default own log, filter all users or one user, pick a Helsinki day, show word count and `VocabTable` with deck name plus `new`/`review`.
- `VocabTable` gained optional deck and label columns. Display names use the email local part, matching the rest of the app.
- "Luyện từ hôm nay" appears only for the signed-in user's Helsinki today with at least one word. It loads `listOwnTodayPracticeLines()` and opens `/practice-file` with those lines. File practice still does not write the log.
- Tests: `src/lib/studyLogUi.test.ts`. Checks: `npm test`, `npm run lint`, `npx tsc --noEmit`, `npm run build`.

---

## Parser bỏ qua dòng trống mọi vị trí; báo lỗi upload rõ
**Ngày:** 2026-11-25
**Trạng thái:** Done

- `parseDeckFile` bỏ qua dòng trống ở mọi vị trí (im lặng), tách cả xuống dòng `\r` đơn, đếm tối đa 500 trên số dòng không trống. Câu lỗi chỉ cách sửa (thiếu `;`, thiếu từ, thiếu nghĩa, trùng từ).
- `ParseErrorList` chuyển ra `src/components/ParseErrorList.tsx` (dùng chung). `/decks/new` hiện mọi lỗi như cũ. `/practice-file` hiện danh sách lỗi, tối đa 20 lỗi đầu.
- `canSave` không đổi. File chỉ toàn dòng trống vẫn ra 0 từ hợp lệ và 0 lỗi → «File không có dòng hợp lệ nào.»

---

## Practice Level 2: nợ 3/2/1 + luật loại câu + exclude_ids
**Ngày:** 2026-11-16
**Trạng thái:** Done

- Bỏ retry một lần cùng type trên `/practice/:deckId`. `src/lib/practiceSession.ts`: `repeatDebt` 3/2/1, nhét lại qua `computeReinsertGap` (import từ `session.ts`, không sửa file đó). Mẻ loại câu lần sai 1 và 2 có ít nhất một `fill_blank`; lần 3+ chỉ `fill_blank`. Hiện đáp án sau mọi lần sai. Từ khó = `totalWrong >= 2`. Không ghi SRS.
- `generateExercise` gửi `exclude_ids` (tối đa 50 id mới nhất). Worker: pool trừ id đó; hết thì sinh mới; không sinh được thì dùng lại câu trong danh sách, bỏ cooldown lúc chọn, vẫn bump `times_shown`.
- Docs: DECISIONS, REQUIREMENTS v0.3.5, CONTEXT, KI-037. `tsc --noEmit` + `tsc -b` pass.

---

## Apply DB: migration 009 + 010 + 011 + set super admin
**Ngày:** 2026-09-28
**Trạng thái:** Done

- Owner apply `20260916_009_profiles.sql`, `20260926_010_exercise_generation.sql`, `20260928_011_rls_and_super_admin.sql` trên Supabase SQL Editor.
- Set tài khoản owner: `UPDATE profiles SET is_super_admin = true, is_admin = true` — 1 super admin duy nhất.
- Sau 011: RLS profiles SELECT siết (own / admin / owner deck public); UPDATE chỉ super admin; cột `is_super_admin`; `public.is_super_admin()` SECURITY DEFINER; index `generated_exercises` (`vocab_item_id`, `exercise_type`, `times_shown`). `schema.sql` v0.4.0.
- Docs: CONTEXT §2 migration tree + §4 profiles RLS đồng bộ (009/010/011 applied).

---

## Giai đoạn 1 — HUD + MCQ hai chiều + AppLayout nav + Decks CTA
**Ngày:** 2026-09-28

- HUD màn làm bài (Review mix/deck/extra + FilePractice): Câu X/Y + đúng/sai + đồng hồ; X = `questionNumber` (tăng mỗi present kể cả reinsert); Y = `plannedAttempts` (init số từ, += debt 3/2/1 khi sai); cập nhật lúc Tiếp (đóng băng feedback). Thuần hiển thị.
- Fix HUD: bỏ `attemptCount+1` (X vượt Y) → `questionNumber`; xóa `attemptCount` thừa (TS6133 / `npm run build`).
- MCQ hai chiều: tick Gõ / Chọn nghĩa / Chọn từ; `askMode` + `mcqDirection`; `pickForm` trọng số gõ=2 / MCQ=1 (~50/25/25); `meaningPool`. Cả Review lẫn FilePractice.
- Nav: `/review*`, `/practice/:deckId`, `/practice-file` vào `AppLayout`; bỏ `FocusLayout` (form `max-w-xl`). `FocusLayout.tsx` mồ côi — giữ file.
- Decks: nút success «Luyện file tự do» (`buttonSuccessClassName`) cạnh «Tạo deck mới»; mô tả dưới dòng nhịp học.

---

## Giai đoạn 1 — F-07: luyện file tự do `/practice-file`
**Ngày:** 2026-09-28

- `FilePracticePage`: upload (`FileField` + `parseDeckFile`), setup (số từ + type/MCQ), reviewing dùng `applyWrong`/`advanceSession` từ `lib/session` (không Supabase). Done: đúng lần đầu / từng sai / danh sách sai. Route trong `AppLayout`; vào từ Decks. `tsc --noEmit` pass. ReviewPage không sửa (lúc ship F-07).

---

## Giai đoạn 1 — Refactor: `lib/session.ts` (debt + reinsert thuần)
**Ngày:** 2026-09-28

- Rút `SessionCard`, `computeReinsertGap`, `reinsertAtGap`, `applyWrong`, `advanceSession` khỏi `ReviewPage` → `src/lib/session.ts` (không React/Supabase). ReviewPage gọi lại; enroll/persist/JSX không đổi. `tsc --noEmit` pass.

---

## Giai đoạn 1 — ReviewPage: nợ lặp (repeatDebt) + chèn cách N
**Ngày:** 2026-09-28

- `SessionCard`: `totalWrong`, `repeatDebt`, `persisted`; `wrongCount` đóng băng sau lần đúng đầu (SRS). Sai: +debt 3/2/1 theo totalWrong; đúng: persist một lần rồi skip. `handleNext` chèn lại cách N (`0.25 * initialSessionSize`, clamp 3–8) thay vì đẩy cuối; tốt nghiệp khi đúng và `repeatDebt === 0`. Không đổi `srs.ts` / `persistCard` body / `presentCard`. `tsc --noEmit` pass.

---

## Giai đoạn 1 — Admin UI theo super admin (migration 011)
**Ngày:** 2026-09-28

- `Profile.is_super_admin` trong types. `AdminPage`: đọc own-row `is_super_admin`; admin thường xem list (quota + checkbox disabled); super admin sửa được, trừ checkbox `is_admin` dòng mình. Guard client trên `saveQuota` / `saveIsAdmin`. `AdminRoute` không đổi (gate vẫn `is_admin`). `tsc --noEmit` pass.

---

## Giai đoạn 1 — Task 5 bước 4/4: UI luyện tập Level 2
**Ngày:** 2026-09-27

- `/practice/:deckId` (`PracticePage` + `FocusLayout`): owner; `interval_days >= 3`; ưu tiên tổng `times_shown` thấp (2 query + sort client); `PRACTICE_SESSION_LIMIT` 20; random type → Worker; sai tối đa 1 lần gọi lại API; không ghi SRS. Helper `generateExercise.ts`. Nút «Luyện tập» trên DeckDetail.
- Docs: CONTEXT, REQUIREMENTS v0.3.3, DECISIONS, KI-034. `tsc --noEmit` + `tsc -b` pass. Task 5 hoàn tất trên repo.

---

## Giai đoạn 1 — Task 5 bước 3/4: UI admin quota + is_admin
**Ngày:** 2026-09-27

- `AdminRoute` + `AdminPage` `/admin` (trong `AppLayout`): list profiles, filter email, sửa `daily_exercise_quota` (blur, ≥ 0) và `is_admin` (checkbox). Link «Admin» trên nav chỉ khi `is_admin`.
- Docs: CONTEXT, REQUIREMENTS v0.3.2, DECISIONS, KI-033. `tsc --noEmit` + `tsc -b` pass. Chưa UI luyện tập Level 2 (bước 4).

---

## Giai đoạn 1 — Task 5 bước 2/4: Worker + endpoint generate-exercise
**Ngày:** 2026-09-26

- `worker/index.ts` + `wrangler.jsonc` `main` / `ASSETS` / `run_worker_first: ["/api/*"]`. `POST /api/generate-exercise`: verify JWT → secrets → pool hoặc Claude (quota Hướng B). `tsconfig.worker.json` + `@cloudflare/workers-types`.
- `.env.example` / RUNBOOK: Build `VITE_*` vs runtime `SUPABASE_URL`/`SUPABASE_ANON_KEY` + secrets `SERVICE_ROLE`/`ANTHROPIC`. Docs: CONTEXT, REQUIREMENTS v0.3.1, DECISIONS, KI-031/032.
- **CHƯA UI** gọi API; owner set secret + test curl trước bước 3–4.

---

## Giai đoạn 1 — Task 5 bước 1/4: schema Level 2 exercises
**Ngày:** 2026-09-26

- Migration `20260926_010_exercise_generation.sql` + `schema.sql` v0.3.0: `profiles.is_admin` / `daily_exercise_quota`; `exercise_quota_usage`; `generated_exercises`; `public.is_admin()` SECURITY DEFINER (tránh recursion RLS).
- Types: Profile mở rộng; `GeneratedExercise` / `ExerciseQuotaUsage` (`content: unknown`). Docs: CONTEXT, REQUIREMENTS v0.3.0, DECISIONS. Chưa UI / Function / apply DB.

---

## Giai đoạn 1 — Cap 30 từ due mỗi phiên mix `/review`
**Ngày:** 2026-09-25

- `MIX_SESSION_LIMIT = 30` trong `sessionLimits.ts`. Mix due: `order due_date, id` + `limit 30`; leftover giữ `due_date`. `loadRemainingDue` chạy cho mix (count mọi due, không lọc deck) + deck; extra vẫn null ngay. Setup copy mix có «tối đa 30…».
- Docs: CONTEXT, REQUIREMENTS v0.2.6, DECISIONS, KI-007 Closed, KI-028 cập nhật.

---

## Giai đoạn 1 — Tốt nghiệp deck + Học lại từ đầu
**Ngày:** 2026-09-25

- `isGraduated` trên Detail; copy chúc mừng + Button «Học lại từ đầu» (sau Sửa). Reset: `window.confirm` → DELETE progress theo `vocab_item_id` từ `words` → `fetchDeckProgress` refetch; `actionError` / `resetting`.
- Docs: CONTEXT, REQUIREMENTS v0.2.5, DECISIONS (xóa hẳn vs reset cột; confirm; định nghĩa toàn bộ deck).

---

## Giai đoạn 1 — Chặn nháy màn done (await remainingDue trước khi done)
**Ngày:** 2026-09-25

- `handleNext` → `async`; hết queue: `await loadRemainingDue()` (try/catch → null) rồi mới `setPageState('done')`. Gọi mọi mode (mix/extra set null nhanh). JSX done / `loadRemainingDue` nội bộ không đổi.
- Keyboard Enter: `void handleNext()`. Docs: CONTEXT (Session Summary + Remaining due).

---

## Giai đoạn 1 — Cap 20 từ due mỗi phiên ôn deck
**Ngày:** 2026-09-24

- `DECK_SESSION_LIMIT` trong `src/lib/sessionLimits.ts`. Deck due: `order due_date, id` + `limit 20`; leftover giữ `due_date`; mix/extra không đổi (extra vẫn `.limit(20)` inline).
- Done deck: count remaining due (`count: exact`, `head`); «Còn N…» + «Ôn tiếp» (`startReview`) khi N > 0. Copy setup + một câu DeckDetail từ hằng.
- Docs: CONTEXT, REQUIREMENTS v0.2.4, DECISIONS, KI-007 Partial, KI-028.

---

## Giai đoạn 1 — Home: danh sách việc hôm nay theo deck
**Ngày:** 2026-09-24

- Home: bỏ hero due + nút Ôn tập + dòng mix; khối Việc hôm nay (hàng due / xong hôm nay) + lưới 6 số giữ nguyên; empty no-decks không đổi.
- Due / reviewed-today paged (`order id` + range 1000); hôm nay local (`todayLocalIsoDate` + `localMidnightIso`); gợi ý khi tổng due ≤ 10.
- DecksPage: `?tab=public` chỉ set tab ban đầu. Docs: CONTEXT, REQUIREMENTS, DECISIONS, KI-028/029/030.

---

## Giai đoạn 1 — Ôn thêm một deck (extra practice, không ghi DB)
**Ngày:** 2026-09-23

- DeckDetail: `extraCandidatesCount` từ `progressRows` (`interval_days < 30` AND `due_date > today`); hiện Link `/review/:id/extra` + đoạn giải thích chỉ khi `dueTodayCount === 0` và còn ứng viên.
- Route `/review/:deckId/extra` → `ReviewPage`. `extraMode` qua `useMatch`. Owner/scope như deck; không enroll; fetch tối đa 20 từ chưa đến hạn đang học; không `persistCard`. Badge + empty/done copy extra. Mix/deck không đổi.

---

## Giai đoạn 1 — Docs đồng bộ code (enroll / SRS / Level / KI)
**Ngày:** 2026-09-21

- DECISIONS: timing enroll trong `startReview`; ghi DB (enroll + persistCard); entry fatal enroll trừ 23505; làm rõ SM-2 rút gọn + hướng hỏi.
- REQUIREMENTS v0.2.1: L2 readiness roadmap; ranh giới L1/L2; 377 từ ngoài phạm vi.
- KNOWN_ISSUES: KI-026/027/028 (không đụng KI-017; bỏ qua index due — đã KI-006). CURRENT cập nhật.

---

## Giai đoạn 1 — Copy giải thích nhịp học (mix vs deck)
**Ngày:** 2026-09-19

- Dòng mô tả muted trên Home (có dữ liệu), Decks, Detail, Preview `!owned`, Review setup/done. Nav `title`. Đổi hint pool trên DeckForm; Edit `showEditPoolHint`. Không query/state/phím tắt màn học.

---

## Giai đoạn 1 — HomePage empty: copy + nút Tạo deck mới
**Ngày:** 2026-09-19

- Nhánh `!summary || totalDecks === 0`: dòng «Chưa có deck nào.»; phụ muted `text-sm`; `<Link>` `/decks/new` dùng `buttonPrimaryClassName` + `inline-block no-underline` (`mt-6`). Không đổi query/nhánh khác. DecksPage empty trong câu giữ nguyên.

---

## Giai đoạn 1 — Sửa deploy: Workers Static Assets, bỏ `_redirects`
**Ngày:** 2026-09-19

- Xóa `public/_redirects` (lỗi 100324 infinite loop trên luồng Workers). Thêm `wrangler.jsonc`: `name` muisti, `assets.directory` `./dist`, `not_found_handling` `single-page-application`. Không `main`, không thêm wrangler vào package.json.
- Giữ `public/_headers`. Docs: RUNBOOK §3 Workers, DECISIONS (supersede Pages + `_redirects`), CONTEXT, KI-024, KI-021 wording. Không commit / không deploy.

---

## Giai đoạn 1 — Chuẩn bị repo deploy Cloudflare Pages
**Ngày:** 2026-09-19

- `public/_redirects` (`/* /index.html 200`); `public/_headers` (nosniff / referrer / DENY / Permissions-Policy; `/assets/*` immutable). Không CSP, không `404.html`.
- `.node-version` = `22`; `package.json` `engines.node` khớp Vite 8. Không đổi dependencies / lockfile / scripts.
- `.gitignore`: thêm `.env.*` và `!.env.example`. `.env.example`: comment VITE_* vs service role (không đặt trên Pages).
- Docs: RUNBOOK §1/§3, DECISIONS, CONTEXT, KI-021/022/023. Không sửa `src/`, `index.html`, `vite.config.ts`, README, CURRENT. Không commit / không deploy.

---

## Giai đoạn 1 — KI-016: cắt dòng trống cuối trong parseDeckFile
**Ngày:** 2026-09-19

- Sau BOM + `split(/\r?\n/)`, pop các dòng `trim() === ''` ở đuôi. Cap 500 trên số dòng còn lại. Dòng trống giữa file vẫn «Dòng trống».
- Không sửa CreateDeckPage / `canSave`. KI-016 và KI-010 Closed.

---

## Giai đoạn 1 — Xóa `p { margin: 0 }`, bỏ `!mt-*`
**Ngày:** 2026-09-19

- `index.css`: xóa `p { margin: 0 }`; Preflight lo margin 0.
- 10 chỗ `!mt-2`/`!mt-6` → `mt-2`/`mt-6` (Input, Select, Textarea, FileField ×2, DeckForm, Create ×3, Edit). Giữ `!text-base` Review.
- Nhóm `mt-*` trước đây chết: không đổi giá trị; rà không thấy cộng dồn kép chắc. KI-020 Closed.

---

## Giai đoạn 1 — Dọn alias CSS + gộp backLink
**Ngày:** 2026-09-19

- `linkClasses.ts`: `backLinkClassName` / `backLinkBlockClassName`; 4 trang deck + FocusLayout + Review error/empty dùng chung.
- `index.css`: xóa alias cũ, khối media/`html.dark`/`html:not(.dark)`, rule `code`. Giữ `p { margin: 0 }`, `:root` font qua `--font-sans`.
- Xóa `Card.tsx`, `src/assets/*`. `index.html` title Muisti, `lang="vi"`. Auth `Đang tải...`.
- Docs: CONTEXT, DECISIONS, KI-019, KI-020. Không đụng `!mt-*`.

---

## Giai đoạn 1 — ReviewPage Đợt B (màn học järvi)
**Ngày:** 2026-09-19

- JSX `reviewing`: h1 sr-only; tiến độ derived x/y + progressbar; khối Nghĩa; Input (ref + `!text-base`); MCQ tự dựng min-h-11; persist error chỉ khi `!feedback`; feedback `role="status"`; gợi ý phím sm+.
- `persistCard`: `console.error(updateError)` + copy «Không lưu được câu trả lời. Thử lại.» Query/SRS/phím/autofocus không đổi.
- Docs: CONTEXT, DECISIONS, KI-017 Partial, KI-018, REQUIREMENTS, WORKLOG.

---

## Giai đoạn 1 — ReviewPage Đợt A (khung + setup/loading/error/empty/done)
**Ngày:** 2026-09-19

- `FocusLayout`: một `<main>` `max-w-xl`, thanh ← Trang chủ + ThemeToggle; Review ngoài AppLayout.
- Setup: tên deck từ `checkOwner` (`owner_id, name`); `ownerChecked` chỉ UI; checkbox Gõ chữ / Trắc nghiệm; không UUID, không số due.
- Loading/empty/error/done järvi. `startReview` lỗi fetch → copy cố định + `console.error`. Done: lưới 3 ô + VocabTable + hai Link.
- Màn `reviewing` giữ nguyên nội dung (Đợt B). Logic SRS/enroll/phím/autofocus không đổi.
- Docs: CONTEXT, DECISIONS, KNOWN_ISSUES (KI-017), REQUIREMENTS Session Summary.

---

## tinh chỉnh khoảng cách ghi chú/hint/lý do khóa nút trong form Create/Edit

---

## Giai đoạn 1 — CreateDeck + EditDeck järvi
**Ngày:** 2026-09-19
**Trạng thái:** Done

**Đã làm:**
- Tách Select, Textarea, RadioGroup, FileField, DeckForm; Create/Edit dùng chung metadata
- Create: FileField + Xem trước (lỗi trước, VocabTable hợp lệ); Lưu deck + lý do khóa; lỗi insert UI cố định
- Edit: DeckForm + Lưu/Hủy; nhánh loading/notfound/forbidden không `<main>`
- KI-016 Open: newline cuối file → Dòng trống khóa Lưu

---

## tinh chỉnh khoảng cách link quay lại và khối ước lượng Tổng kết

---

## Giai đoạn 1 — DeckDetail + DeckPreview järvi
**Ngày:** 2026-09-19
**Trạng thái:** Done

**Đã làm:**
- Tách `deckLabels.ts`, `Tabs`+`TabPanel`, `DeckHeader`, `VocabTable`; DecksPage chuyển sang Tabs/labels (copy list không đổi)
- Detail: không `<main>`; Header + Tabs ARIA + VocabTable/lưới Tổng kết; Link ôn + Sửa; order vocab `created_at`
- Preview: embed `id`+`created_at`, sort client; Clone `Button loading`; «Chia sẻ bởi» không `:`; profiles `console.error`
- KI-014 / KI-015 Closed; AppShell.tsx không còn trong `src`

---

## Giai đoạn 1 — DecksPage järvi
**Ngày:** 2026-09-19
**Trạng thái:** Done

**Đã làm:**
- Bỏ `<main>` và link «← Trang chủ»; `h1` + `<Link>` «Tạo deck mới» (`buttonPrimaryClassName`)
- Tab Cá nhân/Public: tablist ARIA, roving tabindex, mũi tên + Home/End; số lượng khi đã load
- Hàng deck hairline, không Card; Link tên+meta; owned: Công khai/Riêng tư + Sửa Link + Xóa confirm cũ
- `useEffect` load có cờ `cancelled`; lỗi profiles `console.error`, không hiện UI
- KI-013 Open: F5 giữ `location.state.success`

---

## Login järvi + Input/Button form + đóng KI-012
**Ngày:** 2026-09-19
**Trạng thái:** Done

**Đã làm:**
- `Input`: forwardRef, label/error, w-full, aria lỗi
- `Button`: `loading` (disabled + aria-busy); HomePage/AppLayout không truyền → hành vi cũ
- `LoginPage`: Tailwind + token; `mapAuthError`; try/catch + finally; không hiện message thô
- `useTheme`: override | system; listener OS; chỉ ghi storage khi toggle; script `index.html` chuẩn hóa `'light'|'dark'`
- KI-012 Closed (còn giới hạn: Login/Review không có listener sống)

---

## Giai đoạn 1 — AppLayout + HomePage + ThemeToggle
**Ngày:** 2026-09-19
**Trạng thái:** Done

**Đã làm:**
- Nested route: `AppLayout` bọc `/` + `/decks*`; `ReviewPage` ngoài layout
- Xóa `AppShell.tsx`; logic summary chuyển sang `HomePage` (query/công thức không đổi)
- Header: wordmark, Decks, Ôn tập, `ThemeToggle`, Đăng xuất (`Button` secondary)
- `index.css`: bỏ chrome `#root` Vite + h1 56px; giữ alias cũ
- KI-012: `useTheme` ghi `localStorage` lúc mount — không sửa hook

---

## Giai đoạn 0 — Tailwind + token järvi + dark/light
**Ngày:** 2026-09-19
**Trạng thái:** Done

**Đã làm:**
- Cài `tailwindcss` + `@tailwindcss/vite` v4; plugin trong `vite.config.ts`
- Xóa `App.css` (không được import)
- `index.css`: `@theme` järvi + `@custom-variant dark`; giữ alias `--text`/`--bg`/`--border`/`--accent`… map sang palette mới + `#root` layout cũ
- `useTheme`, `ThemeToggle`, `Button`, `Input`, `Card` — chưa gắn vào `src/pages/`
- Inter + script chống FOUC trong `index.html`

---

## ReviewPage — auto-focus ô gõ chữ Typing
**Ngày:** 2026-09-19
**Trạng thái:** Done

**Đã làm:**
- `typedInputRef` gắn vào `<input>` Typing
- `useEffect` focus khi `pageState === 'reviewing'` + `askMode === 'type'` + `!feedback`; deps gồm `queue` để focus lại mỗi câu mới
- Không đụng phím tắt / `handleSubmit` / `handleNext` / `persistCard` / srs.ts

---

## ReviewPage — phím tắt Enter + A/B/C/D
**Ngày:** 2026-09-19
**Trạng thái:** Done

**Đã làm:**
- MCQ hiện nhãn A/B/C/D theo index `mcqOptions` (đã shuffle)
- `useEffect` `document` keydown chỉ khi `pageState === 'reviewing'`: Enter sau feedback → `handleNext`; A–D khi MCQ chưa feedback → `submitMcqChoice(chosen)` (tránh stale `selectedOption`)
- Không sửa `handleSubmit` / `checkAnswer` / `handleNext` / `persistCard`; Typing Enter lần 1 vẫn form submit HTML
- Không đụng srs.ts / màn setup/done/empty/error

---

## `/decks` — 2 tab Cá nhân / Public
**Ngày:** 2026-09-18
**Trạng thái:** Done

**Đã làm:**
- State `activeTab: 'mine' | 'public'` (default `mine`); filter client `visibleDecks`; không đổi `loadDecks`
- Empty riêng: Cá nhân → tạo deck; Public → chưa có deck công khai
- Không route/query param; không đụng trang khác

---

## profiles + tên người chia sẻ deck (phần trước @)
**Ngày:** 2026-09-17
**Trạng thái:** Done (code) — **migration 009 chưa apply, owner tự chạy SQL Editor**

**Đã làm:**
- File `supabase/migrations/20260916_009_profiles.sql` + cập nhật `schema.sql` (bảng, RLS SELECT authenticated, trigger `on_auth_user_created`, backfill)
- Type `Profile`; `DecksPage` / `DeckPreviewPage`: 2 query (không embed — `decks.owner_id` FK `auth.users`, không FK sang `profiles`)
- `!owned` hiện «Chia sẻ bởi: {phần trước @}»; owned không hiện; không hiện email đầy đủ
- Không đụng DeckDetailPage / ReviewPage / EditDeckPage / CreateDeckPage / AppShell / srs.ts

---

## Tổng kết Tổng trên AppShell (trang chủ)
**Ngày:** 2026-09-17
**Trạng thái:** Done

**Đã làm:**
- `AppShell` fetch lúc mount: deck `owner_id = user.id` + `vocab_items(count)`; toàn bộ `user_vocab_progress` của user
- Khối số liệu sau `h1`, trước link Decks / Ôn tập: tổng deck, tổng từ, đã/chưa học, đã thuộc/đang học, due hôm nay
- `totalDecks === 0` → gợi ý + link `/decks/new`, không hiện toàn 0
- Không streak / thời gian học tổng; không route mới; không đụng DeckDetailPage / DecksPage / ReviewPage / srs.ts

---

## Trang chi tiết deck owner — `/decks/:id` (2 tab + nút ôn)
**Ngày:** 2026-09-16
**Trạng thái:** Done

**Đã làm:**
- Route `/decks/:id` → `DeckDetailPage` (sau edit/preview); owner only
- `DecksPage`: click own → `/decks/:id` (không còn thẳng `/review/:id`); non-own vẫn `/preview`
- Tab Từ vựng: bảng FI | Nghĩa | Trạng thái (Chưa học / Đang học / Đã thuộc)
- Tab Tổng kết: tổng từ, đã/chưa học, đã thuộc/đang học, due hôm nay; thời gian học + số ngày ôn là ước lượng
- Nút «Bắt đầu ôn tập» link `/review/:id` (không phải tab nội dung)
- Non-owner gõ URL: thông báo không quyền + link preview; không lộ số liệu
- Không đụng DeckPreviewPage / srs.ts / ReviewPage / EditDeckPage

---

## Session Summary — màn done sau phiên ôn
**Ngày:** 2026-09-16
**Trạng thái:** Done

**Đã làm:**
- State `completedCards` / `sessionStartTime` / `enrolledCount`; reset lúc `startReview`
- `enrollActivePool` trả thêm `enrolledCount`
- `handleNext` (đúng) đẩy thẻ vào `completedCards` trước khi `slice` queue
- Màn done: thời gian, 3 mức Nhớ dễ/Nhớ/Quên, bảng Từ cần chú ý, dòng từ mới chỉ trên `/review/:deckId`
- Không đụng srs.ts / persist / retry; không trừ idle
- Bỏ `sessionTotal` (done dùng `completedCards.length`; `noUnusedLocals`)

**Verify:** 2026-09-16 — đầy đủ 5/5 case: mixed 3 mức + bảng Từ cần chú ý; elapsed không 0:00; `/review/:deckId` enroll hiện «Có N từ mới…»; all-easy clone 3 từ trên `/review/:deckId` → 3/0/0, không bảng quên; mix (enroll trên deck rồi thoát, ôn mix 3 từ đúng ngay) → không dòng từ mới, 3/0/0.

---

## ReviewPage — check owner lúc mount (UX)
**Ngày:** 2026-09-16
**Trạng thái:** Done

**Đã làm:**
- `useEffect` theo `scopedDeckId`: non-owner / không tìm thấy → `pageState = 'error'` ngay, không hiện màn setup
- Giữ nguyên guard owner trong `startReview` (lớp 2)
- Mix `/review` không đổi (`!scopedDeckId` return sớm)
- Không đổi kiến trúc; không sửa DECISIONS/REQUIREMENTS

**Phụ thuộc tiếp theo:** Verify non-owner URL vẫn cần account thứ 2 nếu chưa có sẵn

---

## Preview + Clone — không học trực tiếp deck public người khác
**Ngày:** 2026-09-16
**Trạng thái:** Done

**Đã làm:**
- Xóa guard public→private trong `EditDeckPage` (kèm `originalVisibility` vì `noUnusedLocals`)
- `ReviewPage.startReview`: khi `scopedDeckId`, fetch `owner_id`; non-owner → error, không enroll; mix không đổi
- `DeckPreviewPage` `/decks/:id/preview`: đọc-only; Clone pattern CreateDeckPage; `(Copy)`, private, pool 20; không copy progress
- `DecksPage`: own → `/review/:id`, không phải mình → `/preview`
- Route `/decks/:id/preview`; đóng KI-011 vì đổi kiến trúc
- `npx tsc --noEmit` pass

**Phụ thuộc tiếp theo:** Verify Clone + URL `/review/:id` non-owner cần account thứ 2 (không có trên session hiện tại)

---

## Verify Clone end-to-end — tài khoản B, deck public của A
**Ngày:** 2026-09-16
**Trạng thái:** Done

**Đã làm:**
- Owner (B) verify tay: bấm Clone trên preview deck public của A → deck mới trên `/decks` của B, tên có hậu tố `(Copy)`, đúng số từ như gốc
- Vào `/review/:id` của deck vừa clone, bấm «Bắt đầu ôn tập» → `enrollActivePool` chạy đúng, enroll từ bình thường, không lỗi

---

## EditDeckPage — sửa metadata deck `/decks/:id/edit`
**Ngày:** 2026-09-16
**Trạng thái:** Done

**Đã làm:**
- Route `/decks/:id/edit` trong auth gate; nút Sửa cạnh Xóa trên `/decks` (owner)
- `EditDeckPage`: load deck, chặn non-owner / not found; form prefill `name` / `meaning_language` / `description` / `visibility` / `active_pool_size`
- Guard public→private: query progress user khác join `vocab_items`; chặn submit nếu có dòng
- Thành công → `/decks` + `location.state`; Hủy không lưu
- Không sửa `vocab_items`; không đụng CreateDeckPage / ReviewPage / srs.ts
- `npx tsc --noEmit` pass
- Verify: private deck sửa name/language/description/pool → lưu, `/decks` hiện đúng + banner; private→public thành công không chặn; public→private (không có user khác) lưu được, query guard không lỗi
- KI-011: không test được case “user khác đang học” (1 session); RLS own-rows khiến guard không thấy progress người khác

**Phụ thuộc tiếp theo:** RPC `SECURITY DEFINER` nếu muốn enforce guard public→private (KI-011)

---

## Verify Active Pool: apply 008 + 2 case pass
**Ngày:** 2026-09-16
**Trạng thái:** Done

**Đã làm:**
- Owner apply `20260916_008_deck_active_pool_size.sql` trên SQL Editor; Table Editor có `decks.active_pool_size`
- Verify `/review/:deckId`: `active_pool_size = 10`, upload 15 từ → enroll đúng 10, không phải 15
- Verify `/review` mix: không insert `user_vocab_progress` mới
- Đóng KI-009 (2026-09-16)

**Phụ thuộc tiếp theo:** UI sửa `active_pool_size` sau khi tạo (chưa chốt UX)

---

## Active Pool Enrollment — 008 + form + enroll trước due fetch
**Ngày:** 2026-09-16
**Trạng thái:** Done (file sẵn — apply 008 trên Dashboard trước khi verify tay)

**Đã làm:**
- Migration `20260916_008_deck_active_pool_size.sql` + `schema.sql`: `decks.active_pool_size` 10–30 default 20
- CreateDeckPage: field "Số từ học cùng lúc", validate, insert cột mới
- ReviewPage: `enrollActivePool` chỉ khi `/review/:deckId`, trước due fetch; mix không enroll
- Enroll defaults khớp schema: ease 2.5, interval 0, review_count 0, due = todayLocalIsoDate()
- Không đụng srs.ts / retry / UPDATE trả hết nợ
- `npx tsc --noEmit`

**Phụ thuộc tiếp theo:** Apply 008; UI sửa pool size sau khi tạo (chưa chốt)

---

## Chốt Active Pool Enrollment (KI-009) — chưa code
**Ngày:** 2026-09-16
**Trạng thái:** Decision recorded

**Đã làm:**
- DECISIONS.md: enroll khi `/review/:deckId`, `active_pool_size` 10–30 default 20, ngưỡng graduate 30 ngày
- KI-009 hướng fix trỏ sang Active Pool, vẫn Open
- Recon CreateDeckPage / DecksPage / schema — chưa implement

**Phụ thuộc tiếp theo:** Prompt implement 008 + CreateDeckPage field + ReviewPage enroll (không gồm UI sửa pool size)

---

## Upload deck: parser + /decks + /decks/new
**Ngày:** 2026-09-14
**Trạng thái:** Done

**Đã làm:**
- `src/lib/deckParser.ts`: parse `từ;nghĩa`, max 500 dòng, lỗi dòng trống / thiếu `;` / vế rỗng / trùng (case-insensitive)
- `DecksPage`: list own+public, count từ, badge visibility, xóa owner (confirm + CASCADE), click → `/review/:deckId`
- `CreateDeckPage`: form + FileReader + preview + Lưu (disabled nếu lỗi / 0 từ / tên trống); `owner_id` truyền tường minh
- Route `/decks/new` trong auth gate; AppShell đã có link Decks
- KI-009: upload không tạo progress → ôn trống
- KI-010: newline cuối file → dòng trống → chặn Lưu
- `npx tsc --noEmit`

**Phụ thuộc tiếp theo:** Chốt cách đưa từ mới vào hàng đợi SRS (KI-009)

---

## Fix 007: DROP tường minh child→parent (re-run an toàn)
**Ngày:** 2026-09-14
**Trạng thái:** Done (file sẵn — chưa apply lại trên Dashboard)

**Đã làm:**
- Sửa comment 007: DROP TABLE CASCADE không drop bảng FK-con
- DROP tường minh: user_vocab_progress → vocab_items → exercises → units → decks
- CREATE + RLS giữ nguyên

**Phụ thuộc tiếp theo:** Starter apply lại 007 trên Dashboard

---

## Migrate schema unit-based → deck-based (wipe data)
**Ngày:** 2026-09-14
**Trạng thái:** Done (file sẵn — chờ apply migration 007 trên Supabase Dashboard)

**Đã làm:**
- Migration `20260914_007_deck_based_schema.sql`: DROP exercises + units CASCADE, CREATE decks / vocab_items / user_vocab_progress + RLS
- Cập nhật `supabase/schema.sql` (source of truth)
- Types: thêm Deck, VocabItem.deck_id; xóa Unit / Exercise
- Xóa UnitListPage, UnitDetailPage, routes `/units`; placeholder `/decks`; AppShell → `/decks`
- ReviewPage: mix mặc định (`/review`); deck cụ thể (`/review/:deckId`)
- Xóa seed-units.ts + unit1/2 JSON; bỏ script `npm run seed`
- DECISIONS + CONTEXT + KI-002 note; `npx tsc --noEmit`

**Phụ thuộc tiếp theo:** Apply 007 trên Dashboard (wipe), rồi UI decks / upload thật

---

## Archive REQUIREMENTS v1 + viết REQUIREMENTS v2 (deck-based)
**Ngày:** 2026-09-14
**Trạng thái:** Done

**Đã làm:**
- Đổi tên REQUIREMENTS.md → REQUIREMENTS_v1_book_based.md + note archived
- Viết REQUIREMENTS.md mới: deck-based, chỉ Level 1, tái dùng srs.ts

---

## Fix: MCQ fallback khi thiếu từ nhiễu trong ReviewPage
**Ngày:** 2026-09-08
**Trạng thái:** Done

**Đã làm:**
- ReviewPage: nếu vocab_items khả dụng làm nhiễu < 3, tự động
  fallback về hình thức "Gõ chữ" cho lượt hỏi đó
- npx tsc --noEmit pass

---

## T1.5 — Ôn tập SRS hàng ngày (F-05)
**Ngày:** 2026-09-08
**Trạng thái:** Done

**Đã làm:**
- Tạo src/lib/srs.ts: classifyAttempt + computeNextReview theo
  đúng công thức DECISIONS.md
- Tạo src/pages/ReviewPage.tsx: setup hình thức (multi-select),
  session queue với retry, 2 hình thức hỏi (gõ chữ/MCQ), update
  DB khi từ trả hết nợ
- Thêm route /review, Link từ AppShell
- npx tsc --noEmit pass

**Phụ thuộc tiếp theo:** T1.6 (F-06: chấm bài tự động MCQ/fill-blank)

---

## T1.5-A — Quyết định thuật toán SRS
**Ngày:** 2026-09-08
**Trạng thái:** Done

**Đã làm:**
- Ghi DECISIONS.md: SM-2 rút gọn 3 mức từ wrong_count trong session
- Không code UI/logic

**Phụ thuộc tiếp theo:** T1.5-B (UI + logic ôn tập)

---

## T1.4 mở rộng — Unmark (bỏ đánh dấu từ)
**Ngày:** 2026-09-08
**Trạng thái:** Done

**Đã làm:**
- Migration 20260908_006: policy DELETE cho
  user_vocab_progress
- UnitDetailPage: nút đánh dấu giờ toggle được — click lại để
  unmark, DELETE row tương ứng
- npx tsc --noEmit pass

**Phụ thuộc tiếp theo:** T1.5 (F-05: ôn tập SRS hàng ngày)

---

## exercises.correct_answer nullable
**Ngày:** 2026-09-08
**Trạng thái:** File sẵn — chờ chạy incremental trên Supabase Dashboard

**Đã làm:**
- Migration 20260908_005: DROP NOT NULL trên exercises.correct_answer
- schema.sql CREATE TABLE: correct_answer jsonb (không NOT NULL)
- seed-units.ts: bỏ coerce null → {}; insert null nguyên
- DECISIONS.md + REQUIREMENTS.md §4
- Chưa chạy SQL; chưa chạy npm run seed

**Phụ thuộc tiếp theo:** Apply 005 trên Dashboard, rồi `npm run seed`

---

## Seed script Unit 1 + Unit 2
**Ngày:** 2026-09-08
**Trạng thái:** Script sẵn — chưa chạy (chủ dự án tự `npm run seed`)

**Đã làm:**
- Cài tsx + dotenv (devDependencies)
- Tạo scripts/seed-units.ts: service role client, insert unit →
  vocab_items → exercises; JSON notes → authoring_notes
- unique book_code+unit_number: reuse id, không insert unit trùng
- null correct_answer → {} (cột NOT NULL)
- Thêm `"seed": "tsx scripts/seed-units.ts"` vào package.json
- Không đụng src/; không chạy seed

**Phụ thuộc tiếp theo:** Chủ dự án chạy `npm run seed`, kiểm tra Table Editor

---

## DDL exercises.source_harjoitus + authoring_notes
**Ngày:** 2026-09-08
**Trạng thái:** File sẵn — chờ chạy incremental trên Supabase Dashboard

**Đã làm:**
- Tạo supabase/migrations/20260908_004_exercises_add_source_notes.sql
- Append ALTER TABLE vào cuối schema.sql
- DECISIONS.md + REQUIREMENTS.md §4 (cột mới, không hiện UI học viên)
- Chưa chạy SQL trên project thật; chưa đụng TypeScript / seed

**Phụ thuộc tiếp theo:** Apply 004 trên Dashboard, rồi seed Unit 1 + Unit 2

---

## T1.4 — Đánh dấu từ chưa biết (F-04)
**Ngày:** 2026-09-08
**Trạng thái:** Done

**Đã làm:**
- Migration 20260908_003: user_vocab_progress + RLS (select/insert/
  update own rows)
- Thêm UserVocabProgress type vào database.ts
- UnitDetailPage: fetch progress hiện có, nút đánh dấu từng vocab item,
  insert với xử lý unique constraint conflict, loading state per-item
- npx tsc --noEmit pass

**Phụ thuộc tiếp theo:** T1.5 (F-05: ôn tập SRS hàng ngày)

---

## T1.4-A — DDL user_vocab_progress + RLS
**Ngày:** 2026-09-08
**Trạng thái:** File sẵn — chờ chạy incremental trên Supabase Dashboard

**Đã làm:**
- Tạo supabase/migrations/20260908_003_user_vocab_progress.sql
- Append bảng + 3 policy (select/insert/update own rows) vào schema.sql
- Không thêm created_at (ngoài spec REQUIREMENTS)
- Chưa chạy SQL trên project thật

**Phụ thuộc tiếp theo:** Xác nhận Table Editor + 3 policy, rồi T1.4-B (UI đánh dấu từ)

---

## T1.3 — Học 1 unit (F-03)
**Ngày:** 2026-09-08
**Trạng thái:** Done

**Đã làm:**
- Thêm VocabItem, Exercise interfaces vào src/types/database.ts
- Tạo src/pages/UnitDetailPage.tsx: Promise.all fetch unit +
  vocab_items + exercises, loading/error/empty state, link back
- Thêm Link to /units/:id trong UnitListPage
- Thêm route /units/:id vào App.tsx
- npx tsc --noEmit pass

**Phụ thuộc tiếp theo:** T1.4 (F-04: đánh dấu từ chưa biết)

---

## Reorganize supabase/ — migration convention
**Ngày:** 2026-09-08
**Trạng thái:** Done

**Đã làm:**
- Tạo supabase/schema.sql (full DDL, source of truth)
- Tạo supabase/migrations/20260908_001_units.sql
- Tạo supabase/migrations/20260908_002_vocab_exercises.sql
- Xóa supabase/migrations/schema.sql (file cũ)
- Cập nhật CONTEXT.md §2, DECISIONS.md

---

## T1.3-A — DDL vocab_items + exercises + RLS
**Ngày:** 2026-09-08
**Trạng thái:** File sẵn — chờ chạy incremental trên Supabase Dashboard

**Đã làm:**
- Append `vocab_items` + `exercises` vào `schema.sql` (giữ nguyên `units`)
- RLS SELECT `authenticated` cả 2 bảng; ghi chỉ service role
- Chưa chạy SQL trên project thật (chủ dự án chỉ dán block T1.3-A)

**Phụ thuộc tiếp theo:** Xác nhận Table Editor + policy, rồi T1.3-B (UI học unit)

---

## T1.2 — Danh sách unit (F-02)
**Ngày:** 2026-09-08
**Trạng thái:** Done

**Đã làm:**
- Chạy migration T1.2-A: tạo bảng units + RLS SELECT authenticated trên Supabase dashboard
- Tạo src/types/database.ts: interface Unit
- Tạo src/pages/UnitListPage.tsx: fetch + loading/error/empty state
- Thêm route /units vào App.tsx
- Thêm Link /units vào AppShell.tsx
- npx tsc --noEmit pass

**Phụ thuộc tiếp theo:** T1.3 (F-03: học 1 unit)

---

## T1.2-A — DDL bảng units + RLS
**Ngày:** 2026-09-08
**Trạng thái:** File sẵn — chờ chạy trên Supabase Dashboard

**Đã làm:**
- Thay placeholder `supabase/migrations/schema.sql` bằng DDL `units` + unique `(book_code, unit_number)` + RLS SELECT `authenticated`
- Chưa chạy SQL trên project thật (chủ dự án chạy trong SQL Editor)

**Phụ thuộc tiếp theo:** Xác nhận Table Editor + policy, rồi T1.2-B (UI danh sách unit)

---

## T1.1 — Đăng nhập (F-01)
**Ngày:** 2026-09-07
**Trạng thái:** Done

**Đã làm:**
- Cài react-router-dom ^7.18.3 (bundle types, không cần @types/react-router-dom)
- Tạo src/pages/LoginPage.tsx: form email/password, supabase.auth.signInWithPassword, loading + error state
- Tạo src/pages/AppShell.tsx: placeholder với logout
- Sửa src/App.tsx: BrowserRouter + onAuthStateChange session tracking, redirect logic, loading state
- npx tsc --noEmit pass

**Phụ thuộc tiếp theo:** T1.2 (F-02: danh sách unit)

---

## T1.0 — Scaffold Vite + React + TypeScript + Supabase client
**Ngày:** 2026-09-07
**Trạng thái:** Done

**Đã làm:**
- Khởi tạo Vite + React + TypeScript project vào root (scaffold vào thư mục tạm rồi copy để giữ docs/, .cursorrules, README.md)
- Cài @supabase/supabase-js ^2.116.0
- Tạo src/lib/supabase.ts: Supabase client với requireEnv guard (throw rõ tên biến thiếu)
- Tạo .env.example (VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY)
- Bổ sung .env vào .gitignore (Vite template mặc định chỉ ignore *.local)
- Tạo supabase/migrations/schema.sql placeholder
- npm run dev pass (Vite 8.2.2, React 19.2.8)
- npx tsc --noEmit pass (TypeScript 6.0.2)

**Phụ thuộc tiếp theo:** T1.1 (F-01: đăng nhập)

---

## [2026-09-07] — chore(scaffold): T1.0-B env + Supabase client

- `.gitignore`: thêm `.env` (trước chỉ có `*.local`)
- `.env.example`: `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` (không tạo `.env`)
- `src/lib/supabase.ts`: named export `supabase`; throw nếu thiếu biến — chưa wire UI
- `npx tsc --noEmit` pass
- T1.0 còn lại: `supabase/migrations/schema.sql`

---

## [2026-09-07] — chore(scaffold): T1.0-A Vite + React + TS

- `npm create vite@latest` template `react-ts` (copy vào root, giữ docs/ `.cursorrules` README.md `.git/`)
- `npm install` + `@supabase/supabase-js` (chưa wire client)
- `npm run dev` → VITE 8.2.2 ready http://localhost:5173/ rồi dừng
- `npx tsc --noEmit` pass
- package.json name `muisti` (tránh `vite-tmp` từ folder tạm)
- T1.0 còn lại: env, supabase client, schema.sql placeholder

---

## [2026-09-07] — docs(plan): đồng bộ PLAN_1.md §2 + §4 với thực tế extract

- §2: phụ thuộc full-extract PDF unit 1 **và** unit 2 trước mọi task §3 (kể cả T1.0)
- §4: bỏ số “17 type” — trỏ core set đã chốt trong REQUIREMENTS.md (không phải quyết định mới)

---

## [2026-09-07] — docs: mở rộng exercises.type +2 (dialogue, reading_passage)

- REQUIREMENTS.md: core set 17 → 19; ghi chú lines/speaker trong `correct_answer`
- DECISIONS.md: prepend entry (lưu nguyên văn bài khoá; hồi tố Unit 1, áp Unit 2)
- Chốt trong chat Claude lúc full-extract Unit 2 — ghi docs trước khi JSON Unit 1/2 áp dụng
- Chưa có migration/data thật trên Supabase

---

## [2026-09-03] — docs: đồng bộ README / .cursorrules / entry bản quyền theo SM2

- README.md dòng 3: điểm bắt đầu SM2, SM1 để tương lai
- `.cursorrules` dòng 16: cùng ý
- DECISIONS.md entry bản quyền (2026-09-01): bổ sung SM2 (+ SM1 nếu mở rộng) vào bullet lý do — không tạo entry mới

---

## [2026-09-02] — docs(decisions): bổ sung 2 entry còn thiếu (SM2 + book_code)

- Quyết định đã chốt trong chat Claude trước đó nhưng chưa được ghi vào DECISIONS.md
- Entry A: điểm bắt đầu Suomen Mestari 2 (SM1 retro-fit sau, không loại khỏi scope)
- Entry B: `units.book_code` + `unit_number` độc lập theo cuốn, unique composite
- REQUIREMENTS.md không đổi (đã khớp)

---

## [2026-09-02] — docs(req): đồng bộ REQUIREMENTS.md với SM2 / book_code (bug đồng bộ)

- §1: điểm bắt đầu là Suomen Mestari 2 (SM1 để tương lai) — schema cũ còn ghi SM1
- Bảng `units`: `number` → `unit_number`; thêm `book_code`; unique composite (`book_code`, `unit_number`)
- Không phải quyết định mới — REQUIREMENTS.md chưa được cập nhật khi đã chốt SM2 + đánh số độc lập theo cuốn
- Chưa có migration/data thật trên Supabase

---

## [2026-09-02] — docs(plan): full-extract Unit 1 xong mới được code (kể cả scaffold)

- Cập nhật PLAN_1.md §2: bỏ ngoại lệ “không chặn scaffold / F-01”
- Full-extract nội dung Unit 1 thật (đã soát) phải xong trước mọi task §3, kể cả T1.0

---

## [2026-09-02] — docs(plan): sửa lại bullet PLAN_1.md §4 cho khớp out of scope

- Lần sửa trước lạc ý (đọc như tham chiếu enum). Đổi thành: không tự ý thêm type ngoài core set 17 — chỉ mở rộng khi full-extract unit thật cần thiết

---

## [2026-09-02] — docs(plan): đồng bộ PLAN_1.md §4 với enum exercises.type

- Sửa câu out-of-scope cũ (“Matching và các loại… sau recon sách thật”) — trỏ về `docs/project/REQUIREMENTS.md` (core set 17 type, có thể mở rộng khi full-extract)

---

## [2026-09-02] — docs(schema): chốt exercises.type core set + scene_description

- Thay placeholder `mcq | fill_blank | matching | …` bằng enum 17 type (scan cấu trúc SM2 Kappale 1–3)
- Thêm cột `exercises.scene_description` (text, nullable) cho bài phụ thuộc tranh; tách khỏi `prompt`
- Negative scope: bài nghe, web ngoài, xúc xắc/bàn cờ, dữ liệu địa phương cá nhân, crossword → fill_blank list
- DECISIONS: entry mới (core set mở rộng dần; không tái tạo hình sách)
- Chỉ docs — chưa có migration/data thật trên Supabase

---

## [2026-09-01] — chore(docs): dựng hệ thống tài liệu chuẩn

- Chuyển 4 file gốc vào cấu trúc docs/ mới
- Thêm CURRENT.md, WORKFLOW.md, PATTERNS.md, BLOCKERS.md, KNOWN_ISSUES.md, RUNBOOK.md, USER_GUIDE.md
- Liên quan: setup ban đầu

# DECISIONS — Quyết định kiến trúc

Ghi theo thời gian, mới nhất ở trên. Mỗi entry: tên ngắn, ngày, quyết định, lý do, phạm vi, không làm gì.

---

## Today's new words get places in the session; an unreadable daily number stops only enrollment

**Date:** 2026-12-30

**Decision:**

- A deck session still holds 20 words. Today's unreviewed new words are taken first, then the longest overdue. The rest keep their `due_date` and come in the next session. This replaces the note below that new words may spill into a later session.
- If `my_new_word_limits()` fails, nothing is enrolled and the due words are reviewed. The default is never used instead of a saved number.
- The daily number is also set in the deck forms. A deck whose number cannot be saved after it is created is not created again: the app leaves the form and says so.

**Why:** Oldest-first alone left the day's new words out of the first session with 21 to 30 words due, although the app had just reported adding them. Blocking the whole session for an unreadable setting stopped reviews that do not depend on it.

**Consequence:** With 20 new words a day, a first session can hold no due words at all; they follow with «Ôn tiếp».

**Scope:** `deckSession.ts`, `ReviewPage`, `enrollNewWords`, `DeckForm`, the create and edit pages. `srs.ts`, the 20-word cap, the 30-word limit, the 7-day rule, existing progress and the database are unchanged.

---

## Each learner sets new words a day, from the next day; the due limit goes from 20 to 30

**Date:** 2026-12-30

**Decision:** The daily cap on new words is now per user and per deck (1–20, default 7). A saved number applies from the next Europe/Helsinki day. New words stop only while more than 30 words of the deck are due (was 20). The first batch, the 7-day slot rule, the pool size, the 20-word session cap and `srs.ts` are unchanged.

**Why:** The owner wants learners to set their own pace. Applying it the next day means a change cannot add more words in a day already under way.

**Storage:** one new table, `deck_new_word_settings`, holding the last saved number, the number it replaces and the save time. A trigger sets the last two from the server clock; `my_new_word_limits()` picks today's number with the server's Helsinki date. There is no delete policy, because deleting a row would bring 7 back at once. Before the migration is run the app uses 7 and saving fails with a message.

**Not checked:** `scripts/simulate-new-words.ts` (study every day, 7 new words) shows the same daily review peaks at 20 and 30 due. It does not model skipped days or a higher daily number, so the «about 60 words a day» figure below is not re-established.

**Scope:** `newWords.ts`, `dailyNewWords.ts`, `enrollNewWords.ts`, the forecast, `/decks`, the deck and review pages, migration `20261230_013`.

---

## Three word levels; «Đã thuộc» moves from 30 to 21 days

**Date:** 2026-12-30

**Decision:** Levels are read from `interval_days` and are nested: «Đã học» (started), «Đã nhớ» (7 or more), «Đã thuộc» (21 or more, was 30). Both thresholds live in `src/lib/wordLevels.ts`, and every use of «đã thuộc» reads them, deck completion and the «Ôn thêm» queue included. This replaces the 30-day figure in the older entries below.

**Why:** A learner needs a nearer milestone than «Đã thuộc». 21 days is the convention Anki uses for mature cards; it does not mean the word is remembered for good.

**Effect on existing progress:** nothing is rewritten. Words at 21-29 days now count as «Đã thuộc», so they leave «Đang học» and «Ôn thêm», and a deck can become complete sooner.

**Scope:** `wordLevels.ts`, deck simulation and forecast, deck page, home page, extra review query. `srs.ts`, the new-word rule (slot under 7 days, a separate constant), session caps and the database are unchanged.

---

## New words: slot under 7 days, 7 a day, none over 20 due

**Date:** 2026-12-30

**Decision:** A word holds an active-pool slot only while `interval_days < 7` (was `< 30`). After a deck's first batch, at most 7 new words per deck per Europe/Helsinki day, and none while more than 20 words of the deck are due. The first batch fills the pool. `srs.ts`, the 20-word session cap and existing progress are unchanged.

**Why:** Under the old rule a word kept its slot for about two weeks, so a 200-word deck took most of a year to start. The cap was first set to 10; simulation showed a pool-30 learner who skips days and then clears everything reaching 72 words in a day, so the owner chose 7 (worst case about 60).

**Holding the cap without a migration:** new words are taken in a fixed per-user order, so two sessions starting at once insert the same words and the unique constraint rejects the second batch. «New today» also reads the study log, because on a device outside Finland a word can be reviewed twice in one Helsinki day and its progress row no longer shows it was new.

**Scope:** `src/lib/newWords.ts`, `src/lib/enrollNewWords.ts`, `ReviewPage`, UI copy. No database change.

---

## Parser bỏ qua dòng trống ở mọi vị trí; báo lỗi upload chỉ rõ cách sửa

**Ngày:** 2026-11-25

**Quyết định:** `parseDeckFile` bỏ qua mọi dòng `trim() === ''` (đầu, giữa, cuối), không ghi lỗi và không cảnh báo số dòng bị bỏ. Tách dòng bằng `\r\n` | `\r` | `\n` (vẫn bỏ BOM đầu file). Số dòng báo lỗi là số dòng gốc trong file. Giới hạn 500 đếm trên dòng không trống; vượt thì `validLines` rỗng và một lỗi `File có N dòng, tối đa 500 dòng`. Câu lỗi thiếu `;`, thiếu từ, thiếu nghĩa, trùng từ nói cách sửa. `ParseErrorList` dùng chung; `/practice-file` hiện danh sách lỗi, tối đa 20 lỗi đầu. File rỗng hoặc chỉ dòng trống vẫn ra `validLines` và `errors` rỗng.

**Lý do:** Dòng trống không chứa dữ liệu; chặn nó chỉ gây phiền (khóa Lưu khi file có dòng trống giữa các từ). Xuống dòng `\r` đơn trước đó dính nghĩa của dòng sau mà không báo. Trang luyện file chỉ đếm lỗi, không chỉ dòng cần sửa.

**Phạm vi:** `src/lib/deckParser.ts`, `src/components/ParseErrorList.tsx`, `src/pages/CreateDeckPage.tsx`, `src/pages/FilePracticePage.tsx`. KI-038 Closed.

**Không làm gì:** Không cảnh báo «đã bỏ qua N dòng trống». Không nới `canSave`. Không đổi giới hạn 500 (chỉ đổi cách đếm) và không đổi cách so trùng.

---

## Practice Level 2: nợ giống Level 1 + luật loại câu

**Ngày:** 2026-11-16

**Quyết định:**

- `/practice/:deckId` bỏ retry một lần cùng `exercise_type`. Queue rút/chèn như Level 1: `repeatDebt` cộng 3 / 2 / 1 theo lần sai thứ 1 / 2 / 3+ của từ trong phiên (`totalWrong`), lúc Tiếp trừ 1 và nhét lại một lần tại `computeReinsertGap(initialSessionSize)` (import từ `src/lib/session.ts`, không sửa file đó). Đúng và `repeatDebt === 0` thì từ rời queue. Không trần số lần lặp.
- Loại câu («câu viết» = `fill_blank`): lần đầu là `firstType` bốc 50/50 lúc load. Mỗi lần sai nối thêm một mẻ dài đúng bằng số nợ vừa cộng. Mẻ lần sai 1 (3 phần tử) và lần 2 (2 phần tử) có ít nhất một `fill_blank` ở vị trí ngẫu nhiên, phần còn lại 50/50 lúc tạo mẻ. Lần sai 3 trở đi: một `fill_blank`. Phần `pendingTypes` còn lại từ các lần sai trước giữ nguyên loại.
- Hiện đáp án đúng sau mọi lần sai, kể cả lần đầu (MCQ hiện option đúng).
- Từ khó trên màn xong: `totalWrong >= 2`. Chỉ báo «Làm lại» khi `totalWrong > 0`. Tiến độ vẫn đếm từ đã xong / số từ ban đầu (cap 20), không tăng vì lần lặp. Không ghi `user_vocab_progress`.
- `POST /api/generate-exercise` nhận `exclude_ids` tùy chọn (bỏ qua hoặc `[]` = hành vi cũ; nếu có thì mảng tối đa 50 UUID, sai thì 400). Khi có danh sách: pool cùng từ + loại, không cooldown, `times_shown` thấp nhất, trừ các id đó, rồi bump. Hết pool thì sinh mới (quota Hướng B). Không sinh được (hết quota, Claude lỗi/billing, insert fail) thì dùng lại một id trong `exclude_ids` của đúng từ + loại, `times_shown` thấp nhất, bỏ qua cooldown lúc chọn, vẫn bump. Không còn hàng thì trả lỗi như cũ. Response shape không đổi.

**Lý do:** Luyện lại từ sai theo cùng nhịp nợ với Level 1, và ép câu viết vào các lần lặp. `exclude_ids` giảm việc đụng đúng câu vừa hiện; hết pool hoặc hết quota vẫn có câu để luyện.

**Phạm vi:** `src/lib/practiceSession.ts`, `PracticePage.tsx`, `src/lib/generateExercise.ts`, `worker/index.ts`, docs. Không sửa `src/lib/session.ts`, `ReviewPage`, `FilePracticePage`, không DDL.

**Không làm gì:** Không trần vòng lặp. Không persist phiên qua F5. Không đổi SRS.

**Thay thế:** phần «tối đa 1 lần làm lại cùng type, sai lần 2 sang từ tiếp» trong «Task 5 bước 4» — đánh dấu Superseded bên dưới.

---

## Review + Practice + FilePractice trong AppLayout; form max-w-xl

**Ngày:** 2026-09-28

**Quyết định:** `/review`, `/review/:deckId`, `/review/:deckId/extra`, `/practice/:deckId`, `/practice-file` là children của `<Route element={<AppLayout/>}>` (nav Muisti / Decks / Ôn tập + ThemeToggle + Đăng xuất giống Decks). Bỏ wrapper `FocusLayout` trên ba page; mỗi nhánh return bọc `<div className="mx-auto w-full max-w-xl">` để form không kéo rộng trong main `max-w-3xl`. `FocusLayout.tsx` giữ file (hiện không page import).

**Lý do:** Tránh trang ôn/làm bài “lạc” thiếu nav; vẫn giữ độ rộng form cũ.

**Phạm vi:** `App.tsx`, `ReviewPage.tsx`, `FilePracticePage.tsx`, `PracticePage.tsx`. Không đổi session/SRS/HUD logic.

**Không làm gì:** Không xóa `FocusLayout.tsx`. Không đổi auth gate.

**Thay thế:** entry «Tách AppLayout / HomePage; Review ngoài layout…», phần layout Focus của «ReviewPage Đợt A», và bullet FocusLayout trong «Task 5 bước 4» — đánh dấu Superseded bên dưới.

---

## MCQ hai chiều: askMode + mcqDirection; trọng số gõ=2

**Ngày:** 2026-09-28

**Quyết định:** Giữ `AskMode = 'type' | 'mcq'`; thêm `McqDirection = 'meaning' | 'word'`. Ba tick setup → `Form` / `pickForm` (gõ weight 2, mỗi MCQ weight 1 → ~50/25/25). `presentCard` chọn pool (`finnishPool` / `meaningPool`); chấm so `finnishWord` hoặc `translation` theo chiều. Áp `ReviewPage` (mix/deck/extra) và `FilePracticePage`. Review: `vocab_items.select('finnish_word, translation')`.

**Lý do:** Luyện nhận diện hai chiều (từ↔nghĩa) mà không đổi SRS/persist; Cách 2 tránh nhân ba nhánh JSX `askMode`.

**Phạm vi:** `ReviewPage.tsx`, `FilePracticePage.tsx`. Không đổi `session.ts` / `persistCard`.

**Không làm gì:** Không đổi Level 2 Worker MCQ. Không hardcode hex.

**Thay thế:** mô tả MCQ một chiều trong «ReviewPage Đợt B» (và REQUIREMENTS Level 1 cũ) — đánh dấu Superseded bên dưới cho phần hình thức hỏi.

---

## Task 5 bước 4: Level 2 practice — 1 lần lặp khi sai; ưu tiên times_shown; không đụng SRS

**Ngày:** 2026-09-27

**[SUPERSEDED (layout) 2026-09-28]** bởi «Review + Practice + FilePractice trong AppLayout…». Route practice giờ trong `AppLayout` (form `max-w-xl`), không còn `FocusLayout` ngoài layout.

**[SUPERSEDED (retry) 2026-11-16]** bởi «Practice Level 2: nợ giống Level 1 + luật loại câu». Không còn đúng: tối đa 1 lần làm lại cùng `exercise_type`, sai lần 2 sang từ tiếp. Phần còn đúng: ưu tiên `times_shown`, cap 20, owner-only, không ghi SRS, Worker vẫn tăng `times_shown`.

**Quyết định:**

- Route `/practice/:deckId` ngoài `AppLayout`, bọc `FocusLayout`; owner check giống ReviewPage. Nút «Luyện tập» trên DeckDetail.
- Chọn từ: `interval_days >= 3` trên deck; **ưu tiên** từ có tổng `times_shown` (mọi hàng `generated_exercises` của `vocab_item_id`) thấp nhất — tính client sau 2 query (progress join vocab, rồi exercises `.in(ids)`); cap `PRACTICE_SESSION_LIMIT` = 20 trong `sessionLimits.ts`.
- Mỗi từ: random 50/50 `fill_blank`|`mcq`; gọi Worker; chấm ngay (trim + lower cho fill_blank).
- **Sai ≠ ReviewPage:** tối đa **1** lần làm lại cùng `vocab_item_id` + cùng `exercise_type` (gọi lại API — Worker chọn câu pool khác). Sai lần 2 → sang từ tiếp, không rotate-until-correct.
- Không UPDATE `user_vocab_progress` (SRS). Worker vẫn tăng `times_shown` mỗi lần gọi (kể cả lần lặp).
- Lỗi API (429/503/401/khác): thông báo, Thử lại / Bỏ qua từ — không crash cả phiên.
- Helper `generateExercise.ts` là chỗ SPA gọi `/api/*` đầu tiên.

**Lý do:** Level 2 luyện sản xuất ngôn ngữ, không phải SRS; giới hạn 1 retry tránh kẹt vòng; ưu tiên times_shown thấp phân tán exposure bài tập.

**Phạm vi:** `PracticePage`, `generateExercise.ts`, `sessionLimits.ts`, `App.tsx`, `DeckDetailPage`, types content, docs.

**Không làm gì:** Không AuthContext; không đổi Worker/schema; không ghi SRS.

---

## Task 5 bước 3: AdminRoute nested + AppLayout link; sửa quota/admin inline

**Ngày:** 2026-09-27

**Quyết định:**

- **Gate:** `AdminRoute` nested dưới `AppLayout` trong nhánh session (`getUser` → `profiles.is_admin` → `Outlet` hoặc `Navigate` `/`). Không thêm AuthContext.
- **Nav:** link «Admin» chỉ hiện khi AppLayout mount xác nhận `is_admin` (một query); ẩn khi loading / non-admin.
- **UI:** một trang `/admin` — list toàn bộ `profiles` (email + quota + is_admin); filter email client; quota lưu khi blur (số nguyên ≥ 0); checkbox `is_admin` lưu ngay; lỗi update hiện theo dòng, giữ giá trị vừa nhập / revert checkbox nếu fail.
- Bảo vệ thật vẫn ở RLS (`public.is_admin()` UPDATE); UI gate chỉ UX.

**Lý do:** Khớp pattern hiện tại (session gate ở App + getUser per page); nested `AdminRoute` + `Outlet` giống cách mở rộng role mà không đổi AuthRoutes.

**Phạm vi:** `AdminRoute.tsx`, `AdminPage.tsx`, `App.tsx`, `AppLayout.tsx`, docs Task 5 bước 3.

**Không làm gì:** Không AuthContext; không UI luyện tập Level 2; không đổi schema / Worker.

---

## Task 5 bước 2: Worker entry trên Static Assets; secrets sau verify; quota Hướng B

**Ngày:** 2026-09-26

**Quyết định:**

- Giữ **Workers Static Assets** + thêm `main: worker/index.ts` (không chuyển Cloudflare Pages / `functions/`). `assets.binding = "ASSETS"`, `run_worker_first: ["/api/*"]` để `/api/*` vào Worker trước; request khác → `env.ASSETS.fetch`.
- Endpoint: `POST /api/generate-exercise`. Verify JWT qua `GET /auth/v1/user` (anon key) **trước**; rồi mới kiểm tra secret thiếu → `503 server_misconfigured` (không lộ thiếu cấu hình cho request chưa xác thực).
- Worker runtime env (không `VITE_`): `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `ANTHROPIC_API_KEY`. `VITE_*` chỉ Build variables cho SPA.
- Service role sau verify: đọc/ghi pool + quota + insert (bỏ RLS có chủ đích). Sinh mới chỉ khi vocab thuộc deck **owner** (`vocab_items` + `decks.owner_id`).
- Claude non-200: `429` hoặc `400`/`403` giống billing → `generation_unavailable`; khác → `generation_failed`. Mọi đường fail **không** tăng `generations_used`, **không** insert exercise.
- Quota **Hướng B**: gọi Claude trước, `+1` chỉ sau INSERT thành công. Race multi-tab chấp nhận tạm; Hướng A (reserve/refund) để sau.
- Bảo mật log: không log giá trị secret; không đưa raw Claude body/`error.message` Anthropic ra JSON frontend.

**Lý do:** Cùng origin SPA+API; Pages Functions không khớp stack hiện tại. Secret sau auth giảm dò cấu hình. Hướng B đơn giản hơn refund.

**Phạm vi:** `worker/index.ts`, `wrangler.jsonc`, `tsconfig.worker.json`, `.env.example`, RUNBOOK secrets, docs Task 5.

**Không làm gì:** Không UI; không đổi schema; không implement Hướng A / rate-limit Worker.

---

## Task 5 schema: quota theo user; is_admin trên profiles; content jsonb; owner-only write exercises

**Ngày:** 2026-09-26

**Quyết định:**

- **Quota sinh bài:** cột `profiles.daily_exercise_quota` (default 10) + bảng `exercise_quota_usage` `(user_id, usage_date)` — mỗi user một hạn mức riêng (admin chỉnh được), không hằng số toàn cục trong code.
- **Admin:** `profiles.is_admin` (default false). Policy UPDATE profiles chỉ cho admin (sửa bất kỳ hàng). Check quyền qua `public.is_admin()` **SECURITY DEFINER** — không `EXISTS (SELECT … FROM profiles WHERE id = auth.uid())` trong policy trên chính `profiles` (Postgres báo infinite recursion).
- **`generated_exercises.content`:** `jsonb` — một cột linh hoạt cho `fill_blank` và `mcq` (shape khác nhau); không tách cột rời theo type.
- **RLS write exercises:** INSERT/UPDATE chỉ khi user là **owner** của deck chứa `vocab_item_id`. SELECT theo visibility deck (public hoặc owner) — giống pattern vocab. Người xem deck public **không** được sinh/sửa bài tập.
- Types: `GeneratedExercise.content: unknown` cho đến khi chốt shape Function/UI. Đề xuất (chờ PO): `fill_blank` → `{ prompt, answer }`; `mcq` → `{ prompt, options: string[], correct }`.

**Lý do:** Quota per-user cho phép admin nới hạn cho tester; jsonb tránh schema cứng khi Claude đổi format nhẹ; owner-only write tránh viewer public đốt quota / ghi rác vào deck người khác.

**Phạm vi:** migration `20260926_010_exercise_generation.sql`; `schema.sql` v0.3.0; `src/types/database.ts`. Docs REQUIREMENTS / CONTEXT.

**Không làm gì:** Không UI, không Cloudflare Function, không Claude API, không đụng decks/vocab/progress cột cũ.

---

## Mix `/review`: cap 30 từ/phiên; không cân bằng deck; không chọn deck

**Ngày:** 2026-09-25

**Quyết định:**

- Mix lấy tối đa `MIX_SESSION_LIMIT` (30) due mỗi phiên — **cao hơn** deck (20) vì gộp nhiều deck; cùng cơ chế `.order('due_date' asc).order('id' asc).limit(...)`, leftover giữ `due_date`, done «Ôn tiếp» qua `loadRemainingDue` (count mọi progress due của user, không lọc `deck_id`).
- **Không** cân bằng số từ giữa các deck trong mix — lấy due sớm nhất trước (nhất quán deck), không round-robin / quota theo deck.
- **Không** UI chọn deck trong mix — giữ scope tối thiểu: gộp tất cả due của user như thiết kế ban đầu.
- Extra vẫn early-return `remainingDue = null`; deck count vẫn lọc theo `vocab_items.deck_id`.

**Lý do:** Mix uncapped (KI-007 Partial) dễ phiên quá dài khi nhiều deck cùng due. 30 > 20 phản ánh gộp nguồn; không thêm ưu tiên deck để tránh phức tạp và lệch SRS lịch.

**Phạm vi:** `src/lib/sessionLimits.ts` (`MIX_SESSION_LIMIT`); `ReviewPage` nhánh mix due + `loadRemainingDue` + setup copy. Docs REQUIREMENTS / CONTEXT / KI-007 Closed.

**Không làm gì:** Không đổi `DECK_SESSION_LIMIT` / nhánh deck / extra /. Không reschedule leftover. Không chọn deck trong mix.

---

## Tốt nghiệp deck + reset: xóa hẳn progress; window.confirm; toàn bộ deck

**Ngày:** 2026-09-25

**Quyết định:**

- **Tốt nghiệp deck** = mọi từ trong deck đã enroll **và** mọi từ đều `interval_days >= 30` (`totalWords > 0 && notEnrolledCount === 0 && graduatedCount === totalWords`). Không đủ nếu chỉ các từ đã enroll đều thuộc mà còn từ chưa học.
- `isGraduated` và `showExtraPractice` tự loại trừ: tốt nghiệp ⇒ không còn `interval_days < 30` ⇒ `extraCandidatesCount === 0`. Không thêm guard `&& !showExtraPractice`.
- **Reset «Học lại từ đầu»:** DELETE toàn bộ dòng `user_vocab_progress` của user cho các `vocab_item_id` của deck (ids từ `words` đã load — DELETE PostgREST không filter qua `vocab_items!inner` như SELECT). Không UPDATE về default; không đụng `vocab_items` / `decks.active_pool_size`. Sau DELETE refetch progress cùng query mount (`fetchDeckProgress`).
- Xác nhận bằng `window.confirm` (cùng pattern xóa deck trên `DecksPage`). Không dựng Modal mới.

**Lý do:** Xóa hẳn đơn giản hơn reset cột (không giữ `review_count` lịch sử — owner chấp nhận mất). Confirm browser giữ nhất quán, chưa có Dialog trong repo. Định nghĩa “toàn bộ deck” tránh tuyên bố tốt nghiệp khi còn từ chưa học.

**Phạm vi:** `DeckDetailPage.tsx` (`isGraduated`, Button reset, `handleResetDeck`, `actionError` / `resetting`). Docs REQUIREMENTS / CONTEXT.

**Không làm gì:** Không DDL / migration. Không sửa `ReviewPage` / `srs.ts` / RLS (policy DELETE own đã có). Không Modal component mới.

---

## Cap 20 từ due mỗi phiên ôn deck; leftover giữ due_date

**Ngày:** 2026-09-24

**Quyết định:**

- Trên `/review/:deckId` (không extra), hàng đợi due cắt **mỗi phiên** tối đa `DECK_SESSION_LIMIT` (20) — **không** phải giới hạn theo ngày, không đếm “hôm nay đã ôn bao nhiêu”. Mix `/review` không cap. Extra giữ `.limit(20)` inline riêng (ứng viên chưa đến hạn), không dùng hằng này.
- Cắt trên DB: `.order('due_date', { ascending: true }).order('id', { ascending: true }).limit(20)`. Quá hạn trước; `id` là tie-break ổn định khi nhiều hàng cùng `due_date`. Session vẫn shuffle sau khi cắt (như mix/extra).
- Leftover **giữ** `due_date` — không UPDATE / dời lịch / chia đều sang ngày sau. Phiên sau lấy tiếp theo cùng thứ tự. Không ghi thêm ngoài `enrollActivePool` + `persistCard` như cũ.
- Không reschedule leftover: dời `due_date` của phần dư là **ghi vào dữ liệu SRS**, làm lệch lịch thật (từ quá hạn bị đẩy sang mai). Giữ nguyên due thì phiên sau tự lấy, Home vẫn hiện «{n} từ đến hạn» / chưa tick cho đến khi hết leftover — **đúng**, không phải bug.
- Từ mới enroll hôm nay (`due_date = hôm nay`, sau các hàng quá hạn) nằm cuối slice → có thể tràn sang phiên sau. `enrollActivePool` không đổi.
- Done deck khi còn due: count read-only `count: 'exact', head: true`; «Còn N từ đến hạn hôm nay.» + «Ôn tiếp» gọi lại `startReview`. Lỗi count → `remainingDue = null`, done không bị chặn.

**Lý do:** Phiên 80–100 từ (upload deck lớn / pool đầy due) quá tải (KI-007). Cap theo phiên, không theo ngày, khớp “ôm tiếp ngay leftover” thay vì giả vờ xong hôm nay.

**Phạm vi:** `src/lib/sessionLimits.ts`; `ReviewPage` nhánh deck due + done; copy setup + một câu `DeckDetailPage`.

**Không làm gì:** Không đụng `srs.ts`, `persistCard`, `enrollActivePool`, mix/extra query, Home, Decks. Không schema / RPC / reschedule leftover.

---

## Home todo: tick từ due_date + last_reviewed_at; không bảng mới

**Ngày:** 2026-09-24

**Quyết định:**

- Tick «Xong hôm nay» **suy ra** từ dữ liệu sẵn có: `dueCount === 0` (progress deck đó `due_date <= hôm nay` local) **và** có ≥ 1 hàng `last_reviewed_at >= localMidnightIso`. Không bảng task, không cột tick, không localStorage, không RPC, không ghi lúc xem Home.
- `localMidnightIso = new Date(y, m, d, 0, 0, 0, 0).toISOString()` từ ngày máy; lọc server `.gte('last_reviewed_at', localMidnightIso)`. Không so prefix ngày UTC. `due_date` dùng `todayLocalIsoDate()`.
- Bỏ hero số due + nút Ôn tập + dòng mix trên Home. Mix vẫn vào từ nav `/review`.
- Gợi ý chỉ khi tổng `dueCount` các deck sở hữu `<= LOW_WORK_THRESHOLD` (10). Ưu tiên deck chưa bắt đầu (0 progress + có từ); không thì `/decks?tab=public`.
- `?tab=public` trên `/decks` chỉ set `activeTab` **lần đầu** (`'public'` / `'mine'`). Đổi tab không ghi URL. Clone `location.state` không đổi.
- Query due / reviewed-today **phải phân trang** (PostgREST cắt im ở 1000). Helper local `.order('id').range(from, from+999)` đến trang < 1000 hàng. Account summary `interval_days, due_date` giữ unpaged (KI-030).

**Gap đã biết:** «Bắt đầu ôn tập» có thể enroll từ mới `due_date = hôm nay` khi pool còn chỗ → deck vừa tick có thể hiện lại chưa xong (KI-029, liên quan KI-028). Extra practice không ghi `last_reviewed_at` nên không tự tick.

**Lý do:** Home hướng việc theo deck, không phải số tổng. Tái sử dụng progress hiện có, đọc-only, không schema mới.

**Phạm vi:** `HomePage.tsx` (todo + gợi ý + paging); `DecksPage.tsx` (initial `tab` only).

**Không làm gì:** Không đụng `srs.ts`, `ReviewPage`, `DeckDetailPage`. Không insert/update/upsert/delete. Không component file mới.

---

## Extra practice («Ôn thêm»): tách khỏi SRS; route path, không query string

**Ngày:** 2026-09-23

**Quyết định:**

- «Ôn thêm» là phiên luyện tập **tách khỏi SRS**. Không `enrollActivePool`. Không `persistCard` — không UPDATE `ease_factor` / `interval_days` / `due_date` / `review_count` / `last_reviewed_at`. Queue, `wrongCount`, màn done chỉ trong memory.
- Chỉ hiện trên `/decks/:id` khi `dueTodayCount === 0` và còn từ đang học chưa đến hạn (`interval_days < 30` AND `due_date > today`), tính từ `progressRows` đã tải.
- Route `/review/:deckId/extra` (path segment). `ReviewPage` lấy `extraMode` bằng `useMatch`, không `?extra=`.

**Lý do:** Ghi SRS khi ôn sớm sẽ rút `interval_days` / đẩy `due_date` và có thể làm từ tốt nghiệp (`>= 30`) sớm hơn — đúng điều product owner không muốn. Path `/extra` tách rõ khỏi `/review/:deckId` (enroll + persist), bookmark/share không lẫn query, và không để `useParams`/`startReview` nhầm mode.

**Phạm vi:** `DeckDetailPage` (link + copy), `App.tsx` route, `ReviewPage` nhánh `extraMode`.

**Không làm gì:** Không đổi `srs.ts`. Không extra trên mix `/review`. Không UI tốt nghiệp/reset. Không bảng / cột mới.

---

## enrollActivePool: lỗi thật là fatal (trừ unique 23505)

**Ngày:** 2026-09-21

**Quyết định:** Lỗi query/insert trong `enrollActivePool` (đọc deck / đếm active / progress hiện có / vocab ids / insert không phải unique) là **fatal**. `startReview` gán message «Không thêm được từ mới. Thử lại sau.» trên màn setup (`role="alert"`), `pageState = 'setup'`, **không** fetch due queue. Ngoại lệ: Postgres unique violation **code `23505`** (tab song song đã insert cùng `(user_id, vocab_item_id)`) vẫn non-fatal, `enrolledCount = 0`, session tiếp tục fetch due. Nhận diện unique bằng **code**, không bằng message. `deckError` cùng path fatal + message enroll (trước đây `startReview` đưa sang `pageState = 'error'` + `LOAD_ERROR_COPY`).

**Lý do:** Nuốt lỗi khiến phiên trống/ngắn mà user không biết vì sao.

**Phạm vi:** `ReviewPage.tsx` (`enrollActivePool`, `startReview`, alert trên setup).

**Không làm gì:** Không đổi thuật toán enroll / SRS / mix. Không đụng KI-017 (`handleSubmit` / `submitMcqChoice`).

---

## Copy giải thích nhịp học; thuật ngữ thống nhất trên UI

**Ngày:** 2026-09-19

**Quyết định:**

- Nhịp học trên UI: mỗi ngày vào deck «Bắt đầu ôn tập» (ôn due + thêm từ mới cho đủ số từ học cùng lúc); sau đó «Ôn tập» mix (due mọi deck, không thêm từ mới).
- Thuật ngữ: **Đang học** = đang ôn (`interval_days < 30`). **Đã thuộc** = nhớ chắc, ôn thưa (`>= 30`), không phải xong hẳn (sai thì quay về học). **Đã học** gồm Đã thuộc. **Đến hạn hôm nay** gồm cả quá hạn. Không hiện pool / enroll / graduate / due trên UI.
- Setup Review: không hiện số due / số sẽ thêm (giữ Đợt A: enroll lúc Bắt đầu → lệch nếu hiện trước). Chỉ dòng mô tả mix vs deck. Gợi ý phím setup `hidden sm:block` `aria-hidden`.
- Ghi chú «Số từ học cùng lúc»: đúng cơ chế (thêm từ khi vào ôn deck cho đủ số; từ nhớ lâu rời nhóm đang học). Edit: đổi số không xóa từ đang học.
- Nav `title` hover (Decks / Ôn tập); không `aria-label` thêm. Title không hiện trên mobile (KI-025).

**Lý do:** Recon: UI thiếu mô tả mix vs deck; hint pool cũ («học vững») sai cơ chế.

**Phạm vi:** HomePage (có dữ liệu), AppLayout `title`, DecksPage, DeckDetailPage, DeckPreviewPage (`!owned`), DeckForm + `showEditPoolHint` trên Edit, Review setup/done. Không đổi query/state/phím tắt màn học.

**Không làm gì:** Không thêm query số liệu setup. Không đổi Login / Empty / Error Review / màn học.

---

## Deploy Cloudflare Workers Static Assets; SPA qua wrangler.jsonc

**Ngày:** 2026-09-19

**Quyết định:**

- Project trên Cloudflare là **Workers + Static Assets** (Git integration), không phải Pages cổ điển. Tên Worker `"muisti"` khớp `wrangler.jsonc` `name`.
- SPA fallback: `assets.not_found_handling = "single-page-application"` trong `wrangler.jsonc`, `assets.directory = "./dist"`. Không `main` (không có mã Worker). Không thêm wrangler vào `package.json` — Cloudflare tự chạy wrangler lúc deploy.
- **Xóa** `public/_redirects`. Rule `/* /index.html 200` bị Workers từ chối: *Infinite loop detected* (code 100324) — rewrite 200 về `/index.html` kích hoạt lại cùng rule sau khi strip `.html`/`/index`.
- Giữ `public/_headers` (cú pháp Workers Static Assets: path + header thụt lề). Vite copy vào `dist/_headers`. Không CSP (KI-021).
- Env Vite đặt ở **Build** variables (Settings → Build → Variables and secrets), không chỉ Runtime — Vite nhúng lúc `npm run build`. Không đặt `SUPABASE_SERVICE_ROLE_KEY`.

**Lý do:** Deploy thật gọi `/workers/scripts/muisti/versions`. Tài liệu: [SPA](https://developers.cloudflare.com/workers/static-assets/routing/single-page-application/), [Static Assets](https://developers.cloudflare.com/workers/static-assets/), [_headers](https://developers.cloudflare.com/workers/static-assets/headers/).

**Phạm vi:** `wrangler.jsonc`, xóa `public/_redirects`, RUNBOOK §3, CONTEXT, KI-021 wording, KI-024.

**Không làm gì:** Không `wrangler login` / deploy từ máy local. Không thêm wrangler vào dependencies. Không đổi `src/` / `index.html` / `vite.config.ts`.

**Thay thế:** entry «Deploy Cloudflare Pages qua Git; `_redirects` + `_headers`» (cùng ngày) — đánh dấu Superseded bên dưới.

---

## Deploy Cloudflare Pages qua Git; `_redirects` + `_headers`; ghim Node 22

**[SUPERSEDED 2026-09-19]** bởi «Deploy Cloudflare Workers Static Assets; SPA qua wrangler.jsonc». `_redirects` `/* /index.html 200` gây lỗi 100324 trên luồng Workers. Phần còn đúng: `_headers`, ghim Node 22, anon key + RLS, không CSP, không `404.html`.

**Ngày:** 2026-09-19

**Quyết định:**

- Deploy static SPA lên Cloudflare Pages bằng **Git integration** (repo `nguyenbaolab/muisti`, nhánh `main`). Không wrangler CLI, không GitHub Actions, không Pages Functions.
- SPA fallback tường minh: `public/_redirects` một dòng `/* /index.html 200`. Không dựa hành vi ngầm của Pages. Không tạo `404.html` (file đó làm Pages bỏ chế độ SPA).
- `public/_headers`: header bảo mật cơ bản trên `/*` (`X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`). Cache `public, max-age=31536000, immutable` chỉ cho `/assets/*` (Vite hash tên file). Không cache dài `index.html`.
- **Không** Content-Security-Policy: `index.html` có script inline chống FOUC theme và Google Fonts; CSP cần nonce/hash, dễ làm hỏng app (KI-021).
- Ghim Node 22 qua `.node-version` và `package.json` `"engines": { "node": "^20.19.0 || >=22.12.0" }` (khớp Vite 8 / `@vitejs/plugin-react` 6).
- Env trên Pages (Production + Preview, trước build): `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`. Anon key là khóa công khai; quyền dữ liệu do RLS. Không đặt `SUPABASE_SERVICE_ROLE_KEY` trên Pages.

**Lý do:** Handoff cũ ghi «deploy Cloudflare Pages» nhưng repo chưa có file host tĩnh. `BrowserRouter` không basename — F5 trên `/decks/:id` / `/review/:deckId` cần fallback. Git integration đủ cho SPA không có Worker.

**Phạm vi:** `public/_redirects`, `public/_headers`, `.node-version`, `package.json` engines, `.gitignore` (`.env.*` + `!.env.example`), `.env.example` comment, RUNBOOK §1/§3, CONTEXT, KNOWN_ISSUES.

**Không làm gì:** Không wrangler, không workflows, không CSP, không đổi `src/` / `index.html` / `vite.config.ts` / dependencies.

---

## Parser bỏ qua dòng trống cuối file

**[SUPERSEDED 2026-11-25]** bởi «Parser bỏ qua dòng trống ở mọi vị trí; báo lỗi upload chỉ rõ cách sửa». Dòng trống giữa file và đầu file không còn là lỗi. Phần còn đúng: file rỗng hoặc chỉ dòng trống ra `validLines` và `errors` rỗng; `canSave` không nới.

**Ngày:** 2026-09-19

**Quyết định:** `parseDeckFile` cắt các dòng `trim() === ''` ở đuôi (sau BOM + split `\r?\n`) trước khi cap 500 và trước vòng parse. Dòng trống *giữa* file vẫn lỗi «Dòng trống» (dữ liệu sai). File rỗng / chỉ dòng trống → `validLines` và `errors` rỗng (không thêm loại lỗi mới). `canSave` / UI không đổi.

**Lý do:** Editor thường thêm newline cuối; KI-016 khóa Lưu dù từ đều hợp lệ. Cap phải đếm sau khi cắt kẻo 500 từ + `\n` thành 501.

**Phạm vi:** `src/lib/deckParser.ts`. KI-016 / KI-010 Closed.

**Không làm gì:** Không bỏ qua dòng trống giữa file. Không nới `canSave`.

---

## Xóa `p { margin: 0 }`; margin trên `<p>` dùng utility thường

**Ngày:** 2026-09-19

**Quyết định:** Xóa `p { margin: 0 }` khỏi `index.css`. Tailwind v4 Preflight (`@layer base`, `* { margin: 0 }`) đã zero mọi phần tử gồm `p`. Không thêm rule thay thế. Bỏ `!` khỏi `!mt-*` từng dùng để thắng rule unlayered. Quy ước: khoảng cách trên `<p>` dùng `mt-*` / `mb-*` bình thường, không `!` vì lý do margin global.

**Lý do:** Rule unlayered thừa và làm `mt-*` trên `<p>` chết; nhóm đó được thiết kế có khoảng cách.

**Phạm vi:** `index.css` + 10 chỗ `!mt-*` → `mt-*`. Không đổi giá trị `mt-*` nhóm từng bị vô hiệu. Không đụng h1/h2.

**Không làm gì:** Không chỉnh cảm tính khoảng cách nhóm (2). Không sửa `!text-base` trên Input Review (thắng `text-sm`, không liên quan margin).

---

## Dọn alias CSS cũ; gộp backLinkClassName

**Ngày:** 2026-09-19

**Quyết định:**
- Xóa alias Vite (`--text`, `--bg`, `--border`, `--accent`…, `--sans`, `--heading`, `--mono`, `--text-h`, `--code-bg`) và các khối `prefers-color-scheme` / `html.dark` / `html:not(.dark)` chỉ gán lại alias. `h1,h2` dùng `var(--font-sans)` trực tiếp. Xóa rule `code` (không có `<code>` trong `src/`). Giữ `:root` font 18px / letter-spacing / color-scheme, `p { margin: 0 }`, `@theme`.
- `backLinkClassName` nguồn chung `src/components/linkClasses.ts` (không `mb-4`); `backLinkBlockClassName = mb-4 ${base}` cho 4 trang deck. FocusLayout / Review error-empty dùng bản không `mb-4`.
- Xóa `Card.tsx` và `src/assets/*` không import. `index.html` title Muisti, `lang="vi"`. Auth gate `Đang tải...`.

**Lý do:** Mọi trang đã järvi; alias không còn người đọc; copy class back link dễ lệch.

**Phạm vi:** `index.css`, `linkClasses.ts`, trang deck + FocusLayout + ReviewPage import, `App.tsx`, `index.html`. Không đổi `p { margin: 0 }` / `!mt-*`.

**Không làm gì:** Không sửa `--color-accent-hover` thiếu cặp dark. Không đổi tab Public / nav Decks / Email / English / Clone / confirm xóa.

---

## ReviewPage Đợt B: màn học järvi

**Ngày:** 2026-09-19

**[SUPERSEDED (hình thức MCQ một chiều) 2026-09-28]** bởi «MCQ hai chiều: askMode + mcqDirection…». Tiến độ từ / HUD / Typing / Radio tự dựng vẫn đúng; MCQ giờ có hai chiều + trọng số.

**Quyết định:**
- Tiến độ `{x} / {y} từ` derived: `x = completedCards.length`, `y = completedCards.length + queue.length`. Không state mới. Thanh `role="progressbar"`, fill `width` inline phần trăm; y = 0 không render.
- h1 «Ôn tập hôm nay» giữ, `sr-only` trên màn học (tập trung vào thẻ).
- Typing: `Input` `forwardRef` — `typedInputRef` vẫn trỏ `<input>` thật; `className="!text-base"` ghi đè `text-sm` (iOS không zoom); `autoCapitalize`/`autoCorrect`/`spellCheck` tắt.
- MCQ không dùng `RadioGroup`: cần `fieldset disabled` và nhãn A–D đúng thứ tự `mcqOptions` (phím A–D đọc `mcqOptions[index]`). Tự dựng hàng `min-h-11`, radio native `name="mcq"`.
- Lỗi persist: Việt hóa trong `persistCard` (`console.error` + «Không lưu được câu trả lời. Thử lại.»). UI chỉ hiện khi `error && !feedback` — không thêm `setError(null)` vào handler.
- Gợi ý phím: `hidden sm:block` `aria-hidden="true"`; copy Enter / A–D theo ngữ cảnh. Không đổi keyboard/autofocus.
- Nút Trả lời / Tiếp theo: `Button` primary; `disabled={!canSubmit}` là nguồn disable; `loading={saving}` thêm `aria-busy`.

**Lý do:** Đồng bộ järvi; giữ Enter form-native và A–D theo mảng; che lỗi persist cũ hiện cùng «Đúng!» mà không đổi logic xóa error.

**Phạm vi:** JSX nhánh `reviewing` + một chỗ return của `persistCard`. Không sửa `FocusLayout`, setup/done, `srs.ts`, phím, autofocus.

**Không làm gì:** Không state tiến độ. Không `setError(null)` trong submit. Không `RadioGroup`. Không quản lý focus mới.

---

## ReviewPage Đợt A: khung tập trung + setup/empty/error/done

**Ngày:** 2026-09-19

**[SUPERSEDED (FocusLayout ngoài AppLayout) 2026-09-28]** bởi «Review + Practice + FilePractice trong AppLayout…». Copy setup/empty/error/done và `ownerChecked` vẫn đúng; khung giờ là AppLayout + `max-w-xl`.

**Quyết định:**
- Review ngoài `AppLayout` dùng `FocusLayout`: một `<main>` `max-w-xl`, thanh trên «← Trang chủ» + `ThemeToggle`, không hairline, không wordmark. `useTheme` chỉ `setItem` khi bấm toggle — mount trên trang này không tự ghi storage.
- Setup: hiện tên deck từ cùng query `checkOwner` (`select('owner_id, name')`), không UUID. Mix: «Tất cả từ đang đến hạn». Không hiện số từ due / số enroll (cần query mới; enroll chỉ chạy lúc Bắt đầu → dễ lệch nếu hiện trước).
- Chặn flash setup: `ownerChecked` chỉ lớp hiển thị — deck-scoped disable «Bắt đầu ôn tập» đến khi check xong; mix coi như đã checked. Không đổi điều kiện gọi `startReview`.
- Lỗi thô Supabase lúc tải phiên (`progressResult.error`, `vocabResult.error`): `console.error` + chuỗi cố định «Không tải được dữ liệu ôn tập. Thử lại sau.» (`pageState = 'error'`). Lỗi enroll fatal: xem entry 2026-09-21 «enrollActivePool: lỗi thật là fatal».
- Empty: copy phụ mix vs scoped + link Decks / Xem deck. Error: `role="alert"` danger + link preview (nếu scoped) + Decks.
- Done: công thức Session Summary không đổi; lưới 3 ô (Nhớ dễ / Nhớ / Quên); VocabTable khi có từ quên; hai Link «Về trang chủ» / «Xem decks». Không nút «ôn tiếp».
- Màn `reviewing` (nội dung học) giữ nguyên — Đợt B.

**Lý do:** Trang tập trung, không header chung; UUID không đọc được; lỗi Postgres không nên hiện cho user.

**Phạm vi:** `FocusLayout.tsx`, `ReviewPage.tsx` (khung + nhánh A). Không sửa `srs.ts`, enroll, persist, phím tắt, autofocus.

**Không làm gì:** Không số due trên setup. Không Việt hóa lỗi persist lúc học. Không persist phiên khi F5.

---

## Create/Edit järvi; DeckForm + Select/Textarea/RadioGroup/FileField

**Ngày:** 2026-09-19

**Quyết định:**
- Form metadata chung `DeckForm` (không `<form>`, không nút): Tên (`Input`), ngôn ngữ (`Select` vi/English), mô tả (`Textarea`), visibility (`RadioGroup` legend «Chế độ hiển thị», nhãn `visibilityLabel`, mô tả Riêng tư/Công khai), pool (`Input` number + ghi chú cũ). `max-w-lg`, `gap-5`.
- `Select` / `Textarea` / `RadioGroup` / `FileField` bám style `Input` (token, rounded-base, label xs muted, error `role="alert"`). Select giữ mũi tên native (không `appearance-none`). Radio native + `accent-color` token. File: input `sr-only`, nút «Chọn file»/«Đổi file» secondary; reset `input.value` sau change để chọn lại cùng tên.
- Create: Xem trước (Việt hóa); tóm tắt hợp lệ/lỗi; bảng lỗi trước VocabTable hợp lệ; mobile lỗi = danh sách xếp chồng, `sm+` = table; không nền vàng; không VocabTable khi 0 dòng hợp lệ; bỏ cột STT. Nút «Lưu deck»; dòng lý do khóa (chỉ hiển thị, `canSave` không đổi).
- Lỗi Supabase không lộ UI: `console.error` + copy cố định. Value DB `vi`/`en`/`private`/`public` không đổi.

**Lý do:** Hai form gần giống; Input không cover select/textarea/radio/file; preview cũ tràn mobile và hiện message thô.

**Phạm vi:** component mới + `CreateDeckPage` / `EditDeckPage`. Không sửa `deckParser`, DecksPage logic, ReviewPage.

**Không làm gì:** Không nới `canSave` (KI-016 dòng trống). Không kéo thả file. Không cảnh báo dirty Edit.

---

## Detail + Preview järvi; tách Tabs / DeckHeader / VocabTable / deckLabels

**Ngày:** 2026-09-19

**Quyết định:**
- Nhãn dùng chung `src/lib/deckLabels.ts`: `languageLabel` → `Anh`/`Việt` (không kèm «Nghĩa: »); `visibilityLabel` Công khai/Riêng tư (chỉ hiển thị); `sharerNameFromEmail` cắt trước `@` / «Ẩn danh». DecksPage import và tự thêm prefix «Nghĩa: » khi render — copy list không đổi.
- `Tabs` + `TabPanel`: cùng giao diện/hành vi tab DecksPage (tablist ARIA, roving tabindex, mũi tên + Home/End, gạch chân accent). Tab đang chọn **không** `disabled`. `idPrefix` sinh `*-tab-{id}` và `*-tabpanel`.
- `DeckHeader`: h1 + mô tả muted + meta `Nghĩa: … · [visibility] · n từ · [Chia sẻ bởi …]`; `actions` bên phải h1.
- `VocabTable`: caption `sr-only`; `th scope="col"`; hairline giữa hàng; trạng thái chữ màu (muted / accent / success), không badge. Dưới `sm` cột Trạng thái ẩn, nhãn nằm dưới từ Phần Lan. 0 từ → «Deck này chưa có từ vựng.»
- Detail: Link «Sửa» (`/decks/:id/edit`, giả Button secondary) cạnh «Bắt đầu ôn tập». Tổng kết lưới số liệu (nhãn «Đến hạn hôm nay»); ước lượng giữ nguyên chữ. Vocab `.order('created_at')`.
- Preview: embed thêm `id` + `created_at`, sort client `created_at` asc; Clone dùng `Button loading`; «Chia sẻ bởi {tên}» không dấu hai chấm; owner mới hiện visibility.
- Query/status/clone/wordStatus/công thức Tổng kết không đổi ngoài order + id embed.

**Lý do:** Một đợt UI hai trang; tránh lặp tab/bảng/nhãn; sửa tab disabled và thứ tự từ không ổn định.

**Phạm vi:** `Tabs.tsx`, `DeckHeader.tsx`, `VocabTable.tsx`, `deckLabels.ts`, `DeckDetailPage`, `DeckPreviewPage`, `DecksPage` (import Tabs + labels), export `buttonSecondaryClassName`.

**Không làm gì:** Không sửa Create/Edit (nhãn English/Visibility), ReviewPage, `handleClone` logic, KI-013.

---

## DecksPage järvi: tab gạch chân ARIA; hàng hairline; Link tạo deck

**Ngày:** 2026-09-19

**Quyết định:**
- Tab Cá nhân / Public: dạng gạch chân (một hairline `border-b` dưới thanh; tab chọn gạch ~2px `accent` / `accent-dark`). `role="tablist"` + `tab` + một `tabpanel`; `aria-selected` / `aria-controls` / `aria-labelledby`; roving tabindex; ArrowLeft/Right chuyển tab và focus; Home/End tùy chọn. Số lượng tab tính từ `decks` đã fetch (mine = owned, public = !owned); không hiện số khi loading.
- Hàng deck: không Card, không box-shadow, không viền bao quanh từng hàng. Hairline ngăn giữa hàng (`border-b`, hàng cuối không viền). Tên + dòng phụ là một `<Link>` lớn.
- Nhãn visibility Việt hóa chỉ ở hiển thị trên list: `public` → «Công khai», `private` → «Riêng tư». Không đổi giá trị DB. «Chia sẻ bởi {tên}» (bỏ dấu hai chấm).
- «Tạo deck mới» là `<Link to="/decks/new">` dùng `buttonPrimaryClassName` (cùng token/class với `Button` variant primary). Không dùng `Button` + `navigate`.
- «Sửa» là `<Link to="/decks/:id/edit">` (điều hướng = link). «Xóa» là text button; `window.confirm` giữ copy cũ.
- Không search / sort / pagination. Query, công thức owned, route đích, `location.state.success` không đổi. Không sửa `DeckPreviewPage`.

**Lý do:** Đồng bộ UI järvi với AppLayout; tab và hàng deck đọc được bằng bàn phím / screen reader; điều hướng dùng link.

**Phạm vi:** `DecksPage.tsx`; export `buttonPrimaryClassName` từ `Button.tsx` (không đổi hành vi/giao diện `Button`).

**Không làm gì:** Không variant ghost/link cho `Button`. Không sửa F5 làm thông báo clone hiện lại (KI-013). Không đồng bộ nhãn visibility trên Create/Edit/Preview ở slice này.

---

## Input/Button form; Login järvi; theme chỉ persist khi user chọn

**Ngày:** 2026-09-19

**Quyết định:**
- `Input`: `forwardRef`, prop tùy chọn `label` / `error`, `w-full`, `htmlFor`+`useId`, viền danger + `aria-invalid` / `aria-describedby` khi lỗi. Vẫn dùng được Input trần.
- `Button`: prop `loading` (disabled + `aria-busy`); không spinner; caller đổi text.
- `LoginPage` UI järvi, không Card/shadow; lỗi auth Việt hóa (`mapAuthError`), không hiện `signInError.message` thô; `console.error` để debug. Không đăng ký / quên mật khẩu / magic-link.
- Theme: chưa toggle thì theo OS sống (`matchMedia` change); chỉ `localStorage.setItem('muisti-theme')` trong `toggleTheme`. Script FOUC chỉ nhận `'light'|'dark'`.

**Phạm vi:** `Input.tsx`, `Button.tsx`, `LoginPage.tsx`, `useTheme.ts`, `index.html`. HomePage/AppLayout không đổi cách gọi Button.

**Không làm gì:** Không nút «theo hệ thống». Không listener theme trên Login/Review. Không nâng cấp form Create/Edit deck.

---

## Tách AppLayout / HomePage; Review ngoài layout; dọn chrome #root

**Ngày:** 2026-09-19

**[SUPERSEDED (Review ngoài layout) 2026-09-28]** bởi «Review + Practice + FilePractice trong AppLayout…». Phần còn đúng: tách `AppLayout` / `HomePage`, header Decks/Ôn tập/ThemeToggle/Đăng xuất, dọn chrome `#root`.

**Quyết định:** `AppShell` tách thành `AppLayout` (header + `Outlet`) và `HomePage` (Tổng kết Tổng). Route session: layout bọc `/` + mọi `/decks*`. `ReviewPage` (`/review`, `/review/:deckId`) đứng ngoài layout — ôn tập toàn màn hình, không header. Header: wordmark, Decks, Ôn tập, `ThemeToggle`, Đăng xuất (`signOut` không confirm). Không hiện email/tên. `#root` bỏ `text-align: center`, `border-inline`, `width: 1126px`; `h1`/`h2` về cỡ base (1.5rem / 1.125rem). Alias CSS cũ (`--text`, `--bg`, `--border`…) giữ **(đã dọn 2026-09-19 — xem entry «Dọn alias CSS cũ»)**.

**Lý do:** Nền UI järvi; nav dùng chung cho trang deck; phiên ôn không bị header chia sự chú ý.

**Phạm vi:** `App.tsx`, `AppLayout.tsx`, `HomePage.tsx` (xóa `AppShell.tsx`), `index.css`. Query/công thức summary không đổi.

**Không làm gì:** Không sửa `useTheme.ts` / `ThemeToggle.tsx` (hành vi ghi `localStorage` lúc mount — KI-012). Không nâng cấp UI từng trang deck/login/review trong slice này.

---

## profiles + trigger sync email; tên chia sẻ = phần trước @

**Ngày:** 2026-09-17

**Quyết định:** Bảng `public.profiles` (`id` PK = `auth.users.id`, `email text NOT NULL`). Trigger `on_auth_user_created` AFTER INSERT trên `auth.users` (function `handle_new_user` SECURITY DEFINER) copy `id` + `email`. Backfill user hiện có. RLS SELECT: mọi `authenticated` đọc mọi dòng email — chấp nhận vì quy mô nhỏ / invite-only. Tên hiển thị luôn `email.slice(0, indexOf('@'))`; thiếu email → «Ẩn danh». Không hiện email đầy đủ. Không hiện trên deck `owned`.

**Client:** không embed PostgREST `decks.select('..., profiles(email)')` vì `decks.owner_id` FK `auth.users`, không FK `profiles`. Fetch `profiles` query riêng (`.in('id', ownerIds)` / `.eq('id', owner_id)`).

**Phạm vi:** migration 009 + `schema.sql`; `DecksPage`, `DeckPreviewPage`. Không đụng ReviewPage / DeckDetailPage / AppShell.

**Không làm gì:** Cursor không apply SQL. Không display name riêng.

---

## Số liệu thời gian học / số ngày đã ôn trên trang chi tiết deck là ước lượng

**Ngày:** 2026-09-16

**Quyết định:** Tab Tổng kết trên `/decks/:id` (owner) dùng dữ liệu có sẵn, không thêm bảng `review_sessions`. «Bắt đầu học từ» = `decks.created_at` (ngày tạo deck, không phải lần ôn đầu). «Số ngày đã ôn» = số ngày local distinct từ `user_vocab_progress.last_reviewed_at` (mỗi từ chỉ giữ lần ôn gần nhất) — có thể thấp hơn số ngày thật đã mở phiên.

**Lý do:** Tránh schema mới; chấp nhận ước lượng.

**Phạm vi:** `DeckDetailPage` tab Tổng kết. Không đụng `srs.ts` / `ReviewPage` / `DeckPreviewPage`.

**Không làm gì:** Không tính streak. Không log từng phiên ôn.

---

## Deck public người khác: Preview + Clone, không học trực tiếp; bỏ guard public→private

**Ngày:** 2026-09-16

**Quyết định:** Non-owner không ôn trực tiếp trên deck public của người khác. Họ xem `/decks/:id/preview` (đọc-only danh sách từ) và **Clone** thành deck riêng rồi mới học. Deck của chính mình (public hay private) vẫn `/review/:deckId` như cũ. `/review` mix không đổi.

**Clone:** deck mới `name` = gốc + ` (Copy)` (không cho sửa trước khi clone); `visibility = private`; `active_pool_size = 20` (không copy từ gốc); copy `vocab_items`; không copy `user_vocab_progress`. Insert + rollback nếu vocab lỗi — cùng pattern `CreateDeckPage`.

**ReviewPage:** `startReview` khi có `scopedDeckId` fetch `owner_id`; không phải owner → error, không enroll. Mix không vào nhánh này.

**Bỏ guard public→private** trong `EditDeckPage`: người học dùng bản clone độc lập, không phụ thuộc deck gốc nên owner đổi visibility tự do.

**Không hồi tố:** chưa có user thật học deck public của người khác.

**Implemented:** 2026-09-16 — `DeckPreviewPage`, route `/decks/:id/preview`, DecksPage link theo `owned`, ReviewPage owner check, xóa guard EditDeckPage. KI-011 Closed vì đổi kiến trúc, không phải vì sửa được guard RLS.

**Phạm vi:** `DeckPreviewPage`, `DecksPage` link, `ReviewPage.startReview`, `EditDeckPage` bỏ guard, `App.tsx` route. Không đụng `CreateDeckPage` / `srs.ts`.

**Không làm gì:** Không sửa tên trước clone. Không copy pool size / progress. Không xử lý data cũ.

---

## Sửa metadata deck tại `/decks/:id/edit`; chặn public→private nếu user khác đang học

**[SUPERSEDED một phần — guard public→private, 2026-09-16]** — phần chặn public→private không còn áp dụng (xem entry Preview + Clone cùng ngày). Phần sửa 5 cột metadata / trang edit / nút Sửa vẫn còn hiệu lực.

**Ngày:** 2026-09-16

**Quyết định:** Owner được sửa metadata deck sau khi tạo: `name`, `meaning_language`, `description`, `visibility`, `active_pool_size` (đủ 5 cột, không chỉ 4). Trang `/decks/:id/edit`; nút Sửa cạnh Xóa trên `/decks` khi `owner_id === user.id`. Không sửa danh sách `vocab_items` (thêm/xóa/sửa từng từ) ở slice này.

**Guard visibility:** Chỉ khi deck đang `public` trong DB và form đổi sang `private`: nếu có `user_vocab_progress` của user khác (không phải owner) trên từ thuộc deck → chặn submit toàn form, không lưu field nào, cho đến khi user để lại `public` hoặc hủy. Chiều private → public luôn cho phép. Hạ `active_pool_size` dưới `active_count`: cho sửa tự do (không trục xuất).

**Implemented:** 2026-09-16 — `EditDeckPage` + route + nút Sửa. Guard query đúng spec (join `vocab_items!inner`, `.neq('user_id', owner)`). **Hạn chế:** RLS `user_vocab_progress` chỉ SELECT own-rows nên query này **không thấy** progress của user khác khi chạy với session owner; chặn thật sự cần RPC `SECURITY DEFINER` (chưa làm).

**Lý do:** Chốt UX sửa pool size / metadata sau tạo (thay “chưa chốt modal vs edit page”). Public deck đã có người khác enroll thì không được kéo về private (mất quyền SELECT vocab).

**Phạm vi:** `EditDeckPage`, `DecksPage` nút Sửa, route `/decks/:id/edit`. Không đụng `CreateDeckPage` / `ReviewPage` / `srs.ts`.

**Không làm gì:** Không sửa từng từ trong deck. Không thêm RPC/bypass RLS cho guard. Không chặn hạ pool size.

---

## Active Pool Enrollment: enroll progress khi bấm «Bắt đầu ôn tập» trên 1 deck, không lazy-create lúc trả lời

**Ngày:** 2026-09-16

**Quyết định:** Thay thế hoàn toàn “lazy creation” (tạo progress lúc ôn lần đầu — **chưa từng được code**) và F-04 đánh dấu thủ công (đã xóa). Cơ chế mới: **Active Pool**, tự động, user chỉ bấm vào học.

**Enroll** = INSERT dòng `user_vocab_progress` đầu tiên (`due_date` = hôm nay, `review_count` = 0, SRS defaults còn lại). Trước enroll, từ chỉ nằm trong `vocab_items`, không vào hàng đợi ôn.

**Active pool** = các từ của user trên deck đó có `interval_days < 30` (tính động, không lưu cờ). **Graduated** = `interval_days >= 30` — vẫn ở `user_vocab_progress` và vẫn due theo SRS, chỉ không tính vào `active_count`.

**`decks.active_pool_size`:** integer 10–30, default 20, **sửa được sau khi tạo deck**. Không dùng tên `daily_new_words_limit` — không giới hạn theo ngày, không đếm “hôm nay đã enroll bao nhiêu”.

**Công thức:** nếu `active_count < active_pool_size` thì enroll `active_pool_size - active_count` từ ngẫu nhiên trong `vocab_items` của deck mà user **chưa** có progress. Pool tạm vượt N (nhiều từ graduated cùng “Quên” → `interval_days` reset 1): **không trục xuất**, chỉ ngừng enroll thêm cho đến khi pool tụt dưới N.

**Khi chạy:** `enrollActivePool` chạy **trong** `startReview`, sau khi user bấm «Bắt đầu ôn tập», **chỉ khi** có `scopedDeckId` (`/review/:deckId`), **trước** fetch due queue; client-side, không cron. **Không** chạy lúc mount trang, lúc upload deck, hay trên mix `/review`.

**Quên từ graduated:** `computeNextReview` đã reset `intervalDays = 1` khi Quên — không sửa `srs.ts`. Lần mở review sau, từ tự vào lại `active_count`.

**Lý do:** KI-009 — ReviewPage chỉ đọc `user_vocab_progress` + `.update()`; upload không tạo progress → ôn trống.

**Phạm vi (khi implement):** migration 008 cột `active_pool_size`; `CreateDeckPage` nhập lúc tạo; `ReviewPage` enroll trên `/review/:deckId` only. Không đụng `srs.ts` / retry queue / persist khi trả hết nợ.

**Implemented:** 2026-09-16 — migration 008 + form tạo deck + `enrollActivePool` trong `startReview`. Verify cùng ngày: 008 apply (Table Editor); pool=10 / 15 từ → enroll 10 trên `/review/:deckId`; mix `/review` không insert progress mới. UI sửa `active_pool_size` sau khi tạo: `EditDeckPage` `/decks/:id/edit` (cùng ngày).

**Không làm gì:** Không enroll trên mix.

---

## Schema deck-based: wipe data, ownership + visibility, 2 chế độ ôn

**Ngày:** 2026-09-14

**Quyết định:** Bỏ schema unit-based (`units`, `exercises`) và chuyển sang deck-based. Wipe toàn bộ data cũ — không backup, không migrate-in-place. Recreate `vocab_items` + `user_vocab_progress` trên schema mới.

**Ownership + visibility:**
- `decks.owner_id` FK `auth.users`; `visibility` `'public' | 'private'` (default `'private'`)
- Public deck: mọi authenticated SELECT deck + `vocab_items` của nó; chỉ owner UPDATE/DELETE deck
- Private deck: chỉ owner SELECT/INSERT/UPDATE/DELETE deck + `vocab_items`
- Client được INSERT `vocab_items` (luồng upload): chỉ owner của deck cha
- `user_vocab_progress`: giữ nguyên cột; mỗi user có progress riêng khi ôn (kể cả deck public)

**Hai chế độ ôn (ReviewPage):**
1. Theo 1 deck: chỉ từ due thuộc deck đó
2. Mix tất cả: mọi dòng `user_vocab_progress` của user hiện tại đang due (`user_id = auth.uid()` AND `due_date <= today`) — không join lại `decks` để check quyền (có progress nghĩa là user đã từng ôn từ đó)

**`vocab_items` cột mới:** `id`, `deck_id`, `finnish_word`, `translation`, `created_at` — không mang lại `part_of_speech` / `example_sentence` / `notes` / `scene_description`.

**Lý do:** REQUIREMENTS v0.2 đổi hướng khỏi unit/sách; data cũ (unit + exercise) không còn dùng; ownership theo deck cho phép user upload và chia sẻ public/private.

**Phạm vi:** Schema (`decks`, `vocab_items`, `user_vocab_progress` + RLS), types, routes (`/units` xóa, `/decks` placeholder, `/review` + `/review/:deckId`), xóa seed Unit 1/2.

**Không làm gì:** Không backup data. Không build UI chọn/tạo deck trong task migrate. Không đổi thuật toán SRS (`srs.ts` / entry SM-2 bên dưới). Không tự thêm cột vocab cũ.

---

## Thuật toán SRS: SM-2 rút gọn 3 mức, đánh giá tự động từ số lần sai trong session

**Ngày:** 2026-09-08  
**Cập nhật làm rõ (2026-09-21):** đây là **scheduler lấy cảm hứng SM-2 đã đơn giản hóa**, không phải SM-2 chuẩn (không quality 0–5, không nút Dễ/Khó).

**Quyết định:** Thuật toán ôn tập SRS (F-05) dùng biến thể SM-2 rút gọn, 3 mức độ, suy ra tự động từ hành vi trong session — không cho user tự chấm độ khó.

**Tham số thật (khớp `src/lib/srs.ts` + `ReviewPage.tsx`):**
- Không quality 0–5, không nút grade. Grade từ `wrongCount` trong session: `0` → `easy`, `1` → `good`, `>=2` → `forgot`.
- Ease: easy `+0.15`, good `-0.05`, forgot `-0.2`, clamp `[1.3, 2.8]`; ease ban đầu `2.5` lúc enroll.
- Lần ôn đầu (`review_count === 0`): easy 4 ngày, good 2, forgot 1. Lần sau: easy = `max(interval_cũ + 1, round(interval × ease))`, good = `max(interval_cũ + 1, round(interval × ease × 0.6))`, clamp `[1, 180]`; forgot → interval `1`.
- `review_count` **tăng** mỗi lần persist (kể cả forgot), không reset — bảng 4/2/1 chỉ áp dụng một lần mỗi từ.
- `due_date` kiểu `date`, tính client bằng `todayLocalIsoDate()` (lịch địa phương); queue lọc `due_date <= hôm nay local`.
- Hướng hỏi: luôn hiện **nghĩa** (`translation`), user trả lời **từ tiếng Phần Lan**; `decks.meaning_language` chỉ metadata, `ReviewPage` không đọc.

**Cơ chế 2 tầng:**

Tầng 1 (trong session, client-side): mỗi từ trong hàng đợi có retry trên cùng `queue` (sai → tăng `wrongCount`, đẩy lại cuối hàng). Session kết thúc khi mọi từ đã đúng ở lần hỏi cuối. **Ghi DB:** (1) `enrollActivePool` INSERT các dòng progress mới khi bắt đầu phiên deck (trước câu trả lời nào); (2) `persistCard` UPDATE đúng **một lần** khi từ đó trả đúng lần đầu trong session, dùng `wrongCount` tích lũy. Trả lời sai **không** ghi DB. Thoát giữa phiên (F5 / đóng tab): mất queue trong memory (KI-017); **giữ** các dòng đã enroll và mọi từ đã persist khi đúng; chỉ các thẻ chưa trả đúng lần cuối còn `due_date` như trước lần ôn đó.

Tầng 2 (khi 1 từ trả hết nợ trong session, ghi DB đúng 1 lần qua `persistCard`): đếm `wrong_count` = tổng số lần trả lời sai từ đó trong session (trước khi đúng lần cuối). Map sang 1 trong 3 mức:

| `wrong_count` | Mức độ |
|---|---|
| 0 | Nhớ dễ |
| 1 | Nhớ |
| >=2 | Quên |

**Công thức cập nhật `ease_factor`** (sàn 1.3, trần 2.8):
- Nhớ dễ: +0.15
- Nhớ: -0.05
- Quên: -0.20

**Công thức cập nhật `interval_days`** (sàn 1, trần 180):
- Lần ôn đầu tiên của từ (`review_count == 0`): Nhớ dễ → cố định 4 ngày | Nhớ → cố định 2 ngày | Quên → cố định 1 ngày
- Từ lần ôn thứ 2 trở đi (`review_count > 0`):
  - Nhớ dễ: `max(interval_days_cũ + 1, round(interval_days_cũ * ease_factor_mới))`
  - Nhớ: `max(interval_days_cũ + 1, round(interval_days_cũ * ease_factor_mới * 0.6))`
  - Quên: reset về 1

`due_date` = hôm nay local + `interval_days` mới. `review_count += 1` và `last_reviewed_at = now()` áp dụng cho cả 3 mức.

**Lý do:**
- Đánh giá tự động từ `wrong_count` thay vì để user tự chấm ("Dễ/Khó") — dùng hành vi khách quan đã đo được thay vì cảm nhận chủ quan, đúng hướng các SRS hiện đại (FSRS) đang đi
- 3 mức (không phải 4) sau khi kiểm chứng: mức thứ 4 ("Khó nhớ", tách riêng `wrong_count=2` khỏi `wrong_count>=3`) khi test toán học phát hiện không thực sự phạt được (interval vẫn luôn tăng dù ease giảm) và gây lỗi thứ tự khi ease chạm sàn (trường hợp `ease=1.3`, `interval=1`: "Khó nhớ" cho kết quả dài hơn "Nhớ" — sai logic). Gộp `wrong_count>=1` thành 2 mức rõ ràng (Nhớ / Quên ở `>=2`) loại bỏ được lỗi này.
- Sàn `interval_days_cũ + 1` cho cả 2 nhánh Nhớ dễ/Nhớ: chống "low interval hell" — nếu chỉ nhân ease mà không có sàn, từ có ease thấp có thể bị kẹt ở cùng 1 interval nhiều lần liên tiếp dù vẫn đang nhớ được, đi ngược nguyên tắc Anki khuyến nghị (thành công không nên bị phạt bằng cách không tăng khoảng cách)
- Bước khởi đầu cố định (4/2/1 ngày) cho lần ôn đầu tiên, tách khỏi công thức nhân dùng từ lần 2 trở đi: công thức nhân với interval gốc quá nhỏ (0 hoặc 1) không tạo đủ khác biệt có ý nghĩa giữa các mức
- Trần 180 ngày: chặn tăng vô hạn theo cấp số nhân, đảm bảo mọi từ quay lại định kỳ dù đã rất vững
- Công thức đã kiểm chứng bằng test toán học exhaustive (lúc chốt 2026-09-08); **không** có file test tự động trong repo hiện tại (xem KI-027)

**Phạm vi:** Logic tính SRS khi kết thúc 1 từ trong session ôn tập (F-05, T1.5). Áp dụng cho toàn bộ `user_vocab_progress` từ đây về sau.

**Không làm gì:** Không cho user tự chọn mức độ (không có nút "Dễ/Khó" thủ công). Không implement cơ chế "test bất chợt từ đã thuộc lâu" (xem KI-002, để dành sau).

---

## `exercises.correct_answer` cho phép NULL

**[SUPERSEDED bởi migration 007, 2026-09-14]** — quyết định này không còn áp dụng, xem entry 2026-09-14 deck-based.

**Ngày:** 2026-09-08
**Quyết định:** Bỏ NOT NULL trên cột `exercises.correct_answer`.
null có ý nghĩa thật: bài không có đáp án cố định (`free_practice`,
`guided_composition` — luyện nói/viết tự do). Không coerce thành `{}`
khi seed.

**Lý do:**
- `{}` và `null` có ý nghĩa khác nhau: `{}` gợi ý "có object đáp án nhưng
  rỗng", `null` gợi ý "type này vốn không cần correct_answer" — UI
  chấm bài (T1.6) cần phân biệt rõ để biết khi nào bỏ qua chấm điểm
- Giữ đúng dữ liệu gốc từ content JSON thay vì biến đổi lúc seed

**Phạm vi:** Schema cột `exercises.correct_answer`, seed script,
logic chấm bài tương lai (T1.6) sẽ cần check null trước khi chấm.

**Không làm gì:** Không đổi ý nghĩa NOT NULL của `options`
(`options` vẫn nullable như cũ, không liên quan).

---

## Thêm cột `exercises.source_harjoitus` + `exercises.authoring_notes`

**[SUPERSEDED bởi migration 007, 2026-09-14]** — quyết định này không còn áp dụng, xem entry 2026-09-14 deck-based.

**Ngày:** 2026-09-08
**Quyết định:** Thêm 2 cột nullable vào bảng `exercises`:
`source_harjoitus` (int, số thứ tự bài tập gốc trong sách Suomen Mestari 2)
và `authoring_notes` (text, ghi chú của Claude lúc soạn nội dung — vd nguồn
đáp án, cảnh báo cần double-check). Áp dụng khi seed data Unit 1 + Unit 2.

**Lý do:**
- Content JSON (`unit1_complete.json`, `unit2_complete.json`) đã có sẵn 2
  field này ở mỗi exercise — bỏ đi sẽ mất khả năng trace về bài gốc
  trong sách và mất cảnh báo QA quan trọng (vd "không có đáp án chính
  thức từ sách, cần soát kỹ hơn")
- Tách riêng khỏi `correct_answer`/`options` thay vì nhét vào jsonb —
  giữ 2 cột đó sạch, đúng shape theo từng exercise type

**Phạm vi:** Schema bảng `exercises`. Áp dụng cho toàn bộ seed data
từ đây về sau.

**Không làm gì:** Không hiển thị 2 cột này ra UI học viên (chỉ dùng
nội bộ/authoring, không phải nội dung học).

---

## Convention: `supabase/schema.sql` + `supabase/migrations/`

**Ngày:** 2026-09-08  
**Quyết định:** Tách DDL thành 2 lớp:
- `supabase/schema.sql` — full schema luôn up-to-date, dùng để setup project Supabase mới từ đầu
- `supabase/migrations/<YYYYMMDD>_<seq>_<name>.sql` — file incremental riêng cho mỗi lần thay đổi DB, chạy theo thứ tự khi update DB đang có data

**Lý do:**
- Convention rõ ràng hơn
- Dễ track lịch sử thay đổi schema
- Tách biệt "setup mới" vs "update đang chạy"

**Phạm vi:** Toàn bộ thay đổi DB từ đây về sau.

**Không làm gì:** Không dùng Supabase CLI migration runner (vẫn apply thủ công qua SQL Editor).

---

## Mở rộng enum `exercises.type`: thêm `dialogue`, `reading_passage` (lưu nguyên văn bài khoá)

**[SUPERSEDED bởi migration 007, 2026-09-14]** — quyết định này không còn áp dụng, xem entry 2026-09-14 deck-based.

**Ngày:** 2026-09-07  
**Quyết định:** Mở rộng core set `exercises.type` từ 17 lên 19, thêm `dialogue` (hội thoại có speaker) và `reading_passage` (văn xuôi không phân vai). Cả 2 dùng `correct_answer` để lưu cấu trúc `{lines: [{speaker, text}]}`. Áp dụng hồi tố cho Unit 1 đã full-extract trước đó (bổ sung thêm, không sửa nội dung cũ) và cho Unit 2 đang full-extract.

**Lý do:**
- Bài khoá (đoạn văn, hội thoại) trước đó chỉ dùng làm nguồn rút từ vựng/câu hỏi đọc hiểu rồi bị bỏ qua nguyên văn — lãng phí dữ liệu học tự nhiên có giá trị (ngữ điệu, khẩu ngữ thật)
- Cấu trúc `lines`/`speaker` mở đường cho tính năng tương lai (đọc theo vai, TTS phân biệt giọng, shadowing, sinh bài tập tự động) mà không cần nhập liệu lại từ đầu

**Phạm vi:** Schema cột `correct_answer` của bảng `exercises` (không đổi cấu trúc cột, chỉ mở rộng enum type và định nghĩa thêm 1 hình dạng jsonb mới cho `correct_answer`). Áp dụng cho toàn bộ unit đã/đang extract.

**Không làm gì:** Không đổi tên/cấu trúc 17 type cũ đã có. Không thêm cột DB mới.

---

## Điểm bắt đầu: Suomen Mestari 2 (không phải 1)

**Ngày:** 2026-09-02  
**Quyết định:** App bắt đầu nội dung từ Suomen Mestari 2 (không phải cuốn 1) — quyết định có chủ đích, không phải nhầm lẫn. Cuốn 1 **không** bị loại khỏi scope: có thể retro-fit làm nội dung mở rộng trong tương lai, chỉ là chưa làm ở giai đoạn này.

**Lý do:**
- Nhu cầu học thực tế của chủ dự án bắt đầu từ cuốn 2

**Phạm vi:** Toàn bộ nội dung content pipeline, schema `units`.

**Không làm gì:** Không lấy Suomen Mestari 1 làm điểm bắt đầu v0.1. Không loại SM1 khỏi scope vĩnh viễn.

---

## Schema `units`: `book_code` + `unit_number` độc lập theo từng cuốn

**[SUPERSEDED bởi migration 007, 2026-09-14]** — quyết định này không còn áp dụng, xem entry 2026-09-14 deck-based.

**Ngày:** 2026-09-02  
**Quyết định:** Bảng `units` có cột `book_code` (text, ví dụ `'suomen_mestari_2'`) tách biệt với `unit_number` (int). `unit_number` là số thứ tự **độc lập theo từng cuốn** — Kappale 1 của Suomen Mestari 2 và Kappale 1 của Suomen Mestari 1 (nếu retro-fit sau) đều có thể là `unit_number = 1`, không tiếp nối số thứ tự giữa các cuốn. Unique phải là composite (`book_code`, `unit_number`), không unique toàn cục trên `unit_number`.

**Lý do:**
- Cho phép mở rộng thêm cuốn 1 trong tương lai (xem entry Điểm bắt đầu: Suomen Mestari 2) mà không phải đánh lại số thứ tự của cuốn 2 đã có

**Phạm vi:** Schema bảng `units`.

**Không làm gì:** Không unique toàn cục trên `unit_number`. Không đánh số unit tiếp nối xuyên cuốn.

---

## Core set `exercises.type` + cột `scene_description` cho bài phụ thuộc tranh

**[SUPERSEDED bởi migration 007, 2026-09-14]** — quyết định này không còn áp dụng, xem entry 2026-09-14 deck-based.

**Ngày:** 2026-09-02  
**Quyết định:** Chốt enum `exercises.type` thành core set 17 type sau scan cấu trúc 3 unit đầu Suomen Mestari 2 (Kappale 1–3). Coi là bộ lõi — mở rộng dần khi full-extract unit sau phát hiện pattern lặp lại, không quét thêm unit chỉ để “hội tụ” enum cho đủ. Thêm cột `exercises.scene_description` (text, nullable), tách khỏi `prompt`, cho bài tập mà đề gốc phụ thuộc hoàn toàn vào tranh vẽ. Claude mô tả cảnh khách quan lúc authoring (người/vật/hành động quan sát được), không diễn giải ý định hay đáp án. UI hiện khung riêng; styling để ngỏ lúc scaffold.

**Lý do:**
- Scan 3 unit đầu đã đủ để có bộ type dùng được; quét thêm để “đóng băng” enum tốn effort, pattern mới vẫn có thể xuất hiện khi extract thật
- Không tái tạo / hiển thị hình gốc từ sách (bản quyền)
- Mô tả khách quan giữ độ khó: học viên vẫn phải tự hiểu cảnh, không bị lộ đáp án trong text

**Phạm vi:** Schema bảng `exercises`, content pipeline (authoring), UI hiển thị đề bài có tranh.

**Không làm gì:** Không scan thêm unit chỉ để hoàn thiện enum. Không lưu/hiển thị ảnh scan từ sách. Không gộp `scene_description` vào `prompt`.

---

## Chung lịch trình unit, chỉ ôn tập (SRS) là riêng từng người

**[SUPERSEDED bởi migration 007, 2026-09-14]** — quyết định này không còn áp dụng, xem entry 2026-09-14 deck-based.

**Ngày:** 2026-09-01  
**Quyết định:** Tất cả user thấy cùng một danh sách unit. Không khoá/mở unit theo tốc độ của người khác. Chỉ hàng đợi ôn từ vựng (SRS) mỗi ngày khác nhau theo lịch sử nhớ/quên. Vẫn track `user_unit_progress` cho thống kê cá nhân, nhưng không dùng để khoá quyền truy cập unit tiếp theo.

**Lý do:**
- Nhóm học cùng giáo trình — lịch trình chung dễ bàn và theo dõi
- SRS vẫn cần cá nhân hoá vì trí nhớ từng người khác nhau
- Tránh complexity “gating” unit khi quy mô 1 người + bạn bè

**Phạm vi:** Navigation / danh sách unit, bảng `user_unit_progress`, hàng đợi SRS (`user_vocab_progress`).

**Không làm gì:** Không implement unlock/lock unit theo tiến độ cá nhân.

---

## Đăng ký: chỉ admin mời qua email

**Ngày:** 2026-09-01  
**Quyết định:** Không có form đăng ký công khai. Dùng Supabase Auth `inviteUserByEmail` — admin (chủ dự án) thêm từng người; người được mời chỉ set password khi nhận link.

**Lý do:**
- App cá nhân + nhóm nhỏ, không public
- Kiểm soát ai vào được (ưu tiên người đã có sách thật — xem entry Bản quyền)
- Tránh spam / tài khoản lạ trên nội dung giáo trình

**Phạm vi:** Auth, onboarding, RLS authenticated.

**Không làm gì:** Không làm sign-up công khai, magic-link tự đăng ký, hay OAuth social login ở v0.1.

---

## Chuyển từ Cloudflare D1 + Access sang Supabase

**Ngày:** 2026-09-01  
**Quyết định:** Backend/data và identity dùng Supabase (Postgres + Auth). Client gọi trực tiếp qua `supabase-js`, bảo vệ bằng RLS. Không dùng Cloudflare D1 + Access làm data/identity layer.

**Lý do:**
- Cần data dùng chung được cho nhiều app sau này (vd. ý tưởng app báo thức đọc chung quiz/từ vựng)
- Cần identity layer tái dùng được nhiều client — Cloudflare Access chỉ khoá đúng 1 site
- Postgres + RLS phù hợp content dùng chung / progress theo user

**Phạm vi:** Toàn bộ persistence, auth, RLS. Deploy frontend vẫn Cloudflare Pages.

**Không làm gì:** Không dùng D1, KV, hay Cloudflare Access làm auth cho app này.

---

## Bỏ hướng local LLM (Ollama) + app desktop/mobile riêng

**Ngày:** 2026-09-01  
**Quyết định:** Một web app duy nhất. Claude đọc/cấu trúc nội dung sách **một lần lúc soạn bài**. App runtime v0.1 không gọi LLM.

**Lý do:**
- Hướng cũ (2 app desktop + mobile, Ollama local, đồng bộ Tailscale) quá phức tạp so với nhu cầu
- Phải quản lý nhiều model, lo chất lượng tiếng Phần Lan của model 7–9B local
- Một SPA + một nguồn dữ liệu thì các thiết bị tự “linked”
- Claude quy mô lớn hơn, tiếng Phần Lan tốt hơn, phù hợp soạn bài offline khỏi runtime

**Phạm vi:** Kiến trúc sản phẩm, content pipeline, runtime app.

**Không làm gì:** Không Ollama, không app desktop/mobile riêng, không Tailscale sync, không AI chấm bài lúc runtime ở v0.1.

---

## Frontend: Vite + React + TypeScript

**Ngày:** 2026-09-01  
**Quyết định:** Frontend là Vite + React + TypeScript, deploy static SPA lên Cloudflare Pages, gọi Supabase trực tiếp từ client qua `supabase-js`.

**Lý do:**
- Tái dùng kinh nghiệm React/TypeScript từ Varasto
- Không cần SSR: app cá nhân sau login, không cần SEO
- Static SPA trên Cloudflare Pages đủ cho quy mô này

**Phạm vi:** Toàn bộ UI, tooling (`tsc`, Vite), deploy Pages.

**Không làm gì:** Không Next.js, Astro, hay SSR framework khác trừ khi chủ dự án đổi quyết định này.

---

## Tách data dùng chung và theo từng user

**[SUPERSEDED bởi migration 007, 2026-09-14]** — quyết định này không còn áp dụng, xem entry 2026-09-14 deck-based.

**Ngày:** 2026-09-01  
**Quyết định:** Content (`units`, `vocab_items`, `exercises`) dùng chung, chỉ ghi qua service role. Progress (`user_vocab_progress`, `quiz_attempts`, `user_unit_progress`) theo user, RLS `user_id = auth.uid()`.

**Lý do:**
- Nội dung trích từ sách giống nhau cho mọi người
- SRS / bài làm / thống kê unit phải riêng từng người
- Client user thường không được ghi đè nội dung sách

**Phạm vi:** Schema, RLS, cách Cursor/Claude thêm unit mới.

**Không làm gì:** Không cho client authenticated insert/update/delete bảng content.

---

## Bản quyền nội dung sách

**Ngày:** 2026-09-01  
**Quyết định:** Dùng cá nhân + nhóm bạn học chung. Không public / share nội dung đã convert ra ngoài nhóm. Ưu tiên chỉ mời người đã có sách thật.

**Lý do:**
- Giáo trình Suomen Mestari 2 (và Suomen Mestari 1, nếu mở rộng sau này) là tài liệu có bản quyền
- Invite-only giúp giới hạn người thấy nội dung convert
- Đây là ghi chú thực tế, không phải tư vấn pháp lý chính thức

**Phạm vi:** Invite policy, không deploy public, không index nội dung sách ra ngoài app.

**Không làm gì:** Không open registration, không marketing/public share nội dung unit.

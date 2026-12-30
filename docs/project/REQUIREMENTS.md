# REQUIREMENTS — Muisti (Finnish Learning App)

**Phiên bản:** v0.3.10  
**Cập nhật:** 2026-12-30

**Changelog v0.3.10:** «Số từ mới mỗi ngày» is also in the create and edit deck forms. A deck session keeps places for today's new words. When the daily number cannot be read, due words can still be reviewed. The deck header buttons sit below the name on narrow screens.

**Changelog v0.3.9:** Each learner chooses «Số từ mới mỗi ngày» per deck (1–20, default 7), applied from the next Europe/Helsinki day; new words stop only above 30 due words (was 20). Needs migration `20261230_013_daily_new_words.sql`.

**Changelog v0.3.8:** Three word levels by review interval: started («Đã học»), remembered at 7 days or more («Đã nhớ»), learned at 21 days or more («Đã thuộc», was 30; deck completion follows). «Tiến độ học» shows all three per deck, three expected dates and a plain-language explanation.

**Changelog v0.3.7:** New words: a word holds a pool slot only while `interval_days < 7`; at most 7 new words per deck per Helsinki day after the first batch; none while more than 20 words are due. Home page gets the «Tiến độ học» block.

**Changelog v0.3.6:** Parser bỏ qua dòng trống mọi vị trí (kể cả xuống dòng `\r` đơn); tối đa 500 dòng không trống; câu lỗi upload chỉ cách sửa; `/practice-file` hiện danh sách lỗi (tối đa 20 lỗi đầu).

**Changelog v0.3.5:** Practice Level 2 dùng nợ 3/2/1 như Level 1, luật loại câu (`fill_blank` trong mẻ lần sai), hiện đáp án sau mọi lần sai, `exclude_ids` trên `POST /api/generate-exercise`.

**Changelog v0.3.4:** F-07 tự luyện file `/practice-file`; MCQ hai chiều (chọn nghĩa / chọn từ) + trọng số gõ=2; HUD màn làm bài; Review / Practice / FilePractice trong `AppLayout`.

**Changelog v0.3.3:** Task 5 bước 4/4 — UI luyện tập Level 2 `/practice/:deckId` (Worker generate-exercise). Task 5 hoàn tất trên repo.

**Changelog v0.3.2:** Task 5 bước 3/4 — UI admin `/admin` (quota + is_admin). Chưa UI luyện tập Level 2.

**Changelog v0.3.1:** Task 5 bước 2/4 — Cloudflare Worker `POST /api/generate-exercise` (Claude + pool + quota). Chưa UI admin / UI luyện tập.

**Changelog v0.3.0:** Task 5 bước 1/4 — schema Level 2 exercises (`generated_exercises`, `exercise_quota_usage`, `profiles.is_admin` / `daily_exercise_quota`). Chưa Function / UI admin / UI luyện tập.

**Changelog v0.2.6:** Mix `/review` tối đa 30 từ due mỗi phiên (`MIX_SESSION_LIMIT`); leftover giữ `due_date`; done mix có «Ôn tiếp» khi còn due (cùng UI deck).

**Changelog v0.2.5:** Tốt nghiệp deck (mọi từ đã enroll và `interval_days >= 30`; 21 since v0.3.8) + «Học lại từ đầu» xóa toàn bộ `user_vocab_progress` của deck, giữ `vocab_items`.

**Changelog v0.2.4:** Phiên ôn deck (`/review/:deckId`) tối đa 20 từ đến hạn mỗi phiên (không phải mỗi ngày); leftover giữ `due_date`; màn done có «Ôn tiếp» khi còn due.

**Changelog v0.2.3:** Trang chủ là danh sách việc hôm nay theo deck sở hữu (tick từ `due_date` + `last_reviewed_at`); bỏ hero/nút Ôn tập trên Home; `?tab=public` chỉ mở tab Public lần đầu.

**Changelog v0.2.2:** Ôn thêm một deck (`/review/:deckId/extra`) — luyện từ đang học chưa đến hạn, không ghi SRS / không enroll.

**Changelog v0.2.1:** Đồng bộ docs với code — timing enroll, ghi DB giữa phiên, lỗi enroll fatal (trừ 23505), làm rõ SM-2 rút gọn, Level 1/2 roadmap, bỏ todo 377 từ ngoài phạm vi.

---

## 1. Bối cảnh đổi hướng

Muisti v1 (theo sách Suomen Mestari 2, unit/kappale) dừng ở F-06: 44 bài tập extract không đồng nhất cấu trúc `correct_answer`/`options`, không chấm tự động được một cách sạch. Bản v1 đã archive: `docs/project/REQUIREMENTS_v1_book_based.md`.

Lý do đổi hướng: ưu tiên học từ vựng hiệu quả và cho phép nguồn từ ngoài SM2, thay vì số hóa nguyên cuốn sách.

Khai thác nội dung SM2 sâu hơn (bài tập ngữ pháp, vận dụng) là mục tiêu tương lai — không phải scope giai đoạn này.

---

## 2. Mục tiêu Muisti v2 (giai đoạn hiện tại)

Ứng dụng học từ vựng **deck-based**, dùng thuật toán SRS đã kiểm chứng (scheduler lấy cảm hứng SM-2 đã rút gọn 3 mức — xem `DECISIONS.md` và `src/lib/srs.ts`) làm lõi. Người dùng tự upload bộ từ từ bất kỳ nguồn nào (không giới hạn SM2). Roadmap nhiều cấp (Level 1–4); **giai đoạn này chỉ build Level 1**.

---

## 3. Concept cốt lõi: Deck

**Trạng thái:** Done (upload + danh sách + xóa — 2026-09-14; Active Pool Enrollment — 2026-09-16; sửa metadata — 2026-09-16; preview + clone — 2026-09-16; Session Summary — 2026-09-16; trang chi tiết deck — 2026-09-16; Tổng kết Tổng AppShell — 2026-09-17; tên người chia sẻ — 2026-09-17 (009 applied); 2 tab `/decks` — 2026-09-18)

- **Deck** = một bộ từ vựng người dùng upload, độc lập với “unit sách”.
- Metadata: tên deck (bắt buộc); ngôn ngữ nghĩa — Anh hoặc Việt (bắt buộc); mô tả ngắn (optional); visibility public/private (default private); **số từ học cùng lúc** `active_pool_size` (10–30, default 20) lúc tạo deck.
- **Active Pool Enrollment:** Done (verify 2026-09-16; rule changed 2026-12-30). `user_vocab_progress` rows are inserted in `startReview` when «Bắt đầu ôn tập» is pressed on `/review/:deckId` (not on mix `/review`, not on extra, not at mount or upload). The rule lives in `src/lib/newWords.ts`:
  - **First batch** (no progress for this deck): fill the whole pool (`active_pool_size`). The daily cap does not apply.
  - A started word holds a pool slot only while `interval_days < 7` (`NEW_WORD_SLOT_INTERVAL_DAYS`). This is separate from the word levels: «Đã thuộc» is `>= 21`, and «Đang học» is everything started below 21.
  - **Word levels** (`src/lib/wordLevels.ts`), nested and read from the current interval: «Đã học» = started (any interval); «Đã nhớ» = `interval_days >= 7` (`REMEMBERED_INTERVAL_DAYS`); «Đã thuộc» = `interval_days >= 21` (`GRADUATED_INTERVAL_DAYS`, the convention Anki uses for mature cards). A forgotten word goes back to a 1-day interval and so back to «Đã học». A deck is complete when every word is started and «Đã thuộc».
  - After the first batch: at most the learner's daily number of new words per deck per Europe/Helsinki day, never more than the free slots.
  - **Daily number** («Số từ mới mỗi ngày», table `deck_new_word_settings`): per user and deck, whole number 1–20, default 7, chosen on `/decks` beside «Số từ học cùng lúc» or in the create and edit deck forms. A save applies from 0:00 Helsinki the next day; today keeps the old number; the last save before midnight wins. The database sets the save time and answers today's and tomorrow's numbers (`my_new_word_limits()`), so the device clock does not move them. After a save: «Hôm nay: X từ. Từ ngày mai: Y từ.» A failed save says so and keeps the old number.
  - **In the deck forms:** same rule and same save. A new deck gets a row only when the number is not 7, so it uses 7 today and the chosen number from tomorrow, as the form says. If the deck is created but the number cannot be saved, the form is left and `/decks` shows a warning, so no second deck is made. On edit the number is written only when changed; a failed save keeps the form open. If the number cannot be read, the form shows no number, offers a retry, and saving the deck leaves it alone.
  - **When the number cannot be read at session start:** no new words are added (never the default in place of the saved number), the due words are reviewed, and a notice with «Thử lại» is shown: before the first answer, on the done screen and on the nothing-due screen. The first batch needs no number. The deck page shows no number; «Tiến độ học» still reports an error.
  - No new words while more than 30 words of the deck are due (`NEW_WORD_DUE_BACKLOG_LIMIT`; 30 still adds, 31 does not), checked each time a session starts.
  - When the backlog or the pool keeps the number from being reached, the deck page and the review's done / nothing-due screen say which.
  - «New today» is the union of: words with a `new` study log entry for this Helsinki day; unreviewed rows whose `due_date` is on or after the device date at the start of that day; and rows with `review_count = 1` reviewed that day. So a word enrolled earlier and first reviewed today counts for today, and the cap holds on a device set to another time zone. If the log cannot be read, the progress rows alone are used.
  - New words are taken in a fixed per-user order (`newWordOrder`). Two sessions starting at once pick the same words, the second insert hits the unique constraint as a whole, and the cap holds.
  - 7 days / 7 words / 30 due are starting values, not measured ones. Comparison: `npx tsx scripts/simulate-new-words.ts`.
- **Sửa metadata deck:** Done (2026-09-16). Owner sửa `name` / `meaning_language` / `description` / `visibility` / `active_pool_size` tại `/decks/:id/edit`. Không sửa danh sách `vocab_items` (thêm/xóa/sửa từng từ) ở slice này. Public → private không còn guard (học viên dùng bản clone độc lập). Hạ `active_pool_size` dưới active_count hiện tại: cho phép (không trục xuất từ đã enroll).
- **Delete words:** Done (2026-12-30). The deck owner deletes one word or several on `/decks/:id`, always after a confirmation. The word's learning progress is deleted for everyone and cannot be restored; study log entries are kept. Adding single words is still out of scope.
- **Deck public người khác:** Done (verify 2026-09-16, tài khoản B). Xem-trước đọc-only tại `/decks/:id/preview` + **Clone** về deck riêng (`name` + ` (Copy)`, `visibility = private`, `active_pool_size = 20`, copy `vocab_items`, không copy progress). Clone + enroll Active Pool trên bản copy đã verify end-to-end. Không học trực tiếp trên deck gốc. Deck của chính mình (public hay private) vẫn ôn `/review/:deckId` như cũ.
- **Tên người chia sẻ:** Done (code 2026-09-17; 009 applied). Deck không phải của mình trên `/decks` và `/decks/:id/preview` hiện «Chia sẻ bởi {phần trước @}» (không dấu hai chấm). Deck của mình không hiện dòng này. Không hiện email đầy đủ.
- Input: file `.txt` / `.csv`, mỗi dòng `từ_phần_lan;nghĩa`. Parse thuần code (`src/lib/deckParser.ts`) — **không** dùng AI. Tối đa 500 dòng không trống (dòng trống mọi vị trí bị bỏ qua, không báo); dòng lỗi chặn lưu.
- Sau parse: preview xác nhận «Xem trước» (bảng lỗi trước, rồi từ hợp lệ; mobile lỗi xếp chồng). **Không** sửa từng dòng trong preview ở slice này — file phải sạch mới Lưu được (mọi lỗi parse khóa nút). Dòng trống không còn là lỗi.
- Cùng mặt chữ ở hai deck = hai `vocab_items` độc lập, hai dòng `user_vocab_progress` độc lập — không gộp, không chặn trùng.
- UI: `/decks` 2 tab **Cá nhân** / **Public** (state `activeTab`; `?tab=public` mở Public lúc mount, mọi giá trị khác / không có param mở Cá nhân; không sync tab lại URL; tablist ARIA + roving tabindex). Click own → `/decks/:id`; click không phải mình → `/decks/:id/preview`; header: nút success «Luyện file tự do» (`/practice-file`) + `<Link>` giả dạng Button primary «Tạo deck mới» (`/decks/new`); `/decks/:id/edit` sửa metadata (owner, `<Link>` Sửa trên list và trên trang chi tiết); xóa deck (owner) CASCADE vocab + progress, `window.confirm` cũ. Ôn tập vẫn `/review/:deckId` (link trên trang chi tiết). List owned hiện visibility Việt hóa «Công khai» / «Riêng tư» (chỉ hiển thị; giá trị DB `public`/`private` không đổi).
- **Recommended routine (UI copy 2026-09-19):** each day, open one or a few decks and press «Bắt đầu ôn tập» (reviews that deck's due words and adds new ones as the Active Pool Enrollment rule allows), then use the shared «Ôn tập» page `/review` for one more pass over due words from every deck. The mixed page adds **no** new words. Nav `title`: Decks «Xem và học các deck của bạn»; Ôn tập «Ôn các từ đến hạn trong mọi deck».
- **2 tab `/decks`:** Done (2026-09-18; UI järvi 2026-09-19; `?tab=public` 2026-09-24). Cá nhân = deck `owner_id === user` (Sửa/Xóa, không «Chia sẻ bởi»). Public = deck không phải mình (có «Chia sẻ bởi», không Sửa/Xóa). Filter client, không đổi fetch. `tab=public` chỉ set `activeTab` ban đầu (`'public'` / `'mine'`); đổi tab không ghi URL. Dưới h1: dòng nhịp học. Tab Public (không lúc loading): «Deck công khai của người khác. Bấm vào để xem trước, rồi clone về để học.» Empty: Cá nhân «Bạn chưa có deck nào. Tạo deck mới để bắt đầu.» (cụm «Tạo deck mới» là link `/decks/new`); Public «Chưa có deck công khai nào.»
- **Trang chi tiết deck (owner):** Done (2026-09-16; UI järvi 2026-09-19; Ôn thêm 2026-09-23; cap phiên 2026-09-24; tốt nghiệp + reset 2026-09-25). `/decks/:id` chỉ chủ deck. Dưới header: «Bắt đầu ôn tập sẽ ôn các từ đến hạn (tối đa 20 từ mỗi phiên) và thêm từ mới…». 2 tab nội dung: **Từ vựng** (chú giải Chưa học / Đang học / Đã thuộc + bảng đọc-only; trạng thái: Chưa học = chưa progress, Đang học `interval_days < 21`, Đã thuộc `>= 21`; dưới sm trạng thái là dòng phụ) và **Tổng kết** (lưới: tổng từ, đã/chưa học, đã thuộc/đang học, đến hạn hôm nay; dòng «Đã học gồm cả Đã thuộc. Đến hạn hôm nay gồm cả từ đã quá hạn.» rồi «bắt đầu học từ» theo `decks.created_at`; «số ngày đã ôn» = distinct date `last_reviewed_at` — cả hai là ước lượng). Link «Bắt đầu ôn tập» `/review/:id` và link «Sửa» `/decks/:id/edit` — không phải tab nội dung. **Ôn thêm:** từ `progressRows` đã tải (không query mới), `dueTodayCount` = `due_date <= today`, `extraCandidatesCount` = `interval_days < 21` AND `due_date > today`. Chỉ khi `dueTodayCount === 0` AND `extraCandidatesCount > 0`: Link secondary «Ôn thêm (không tính vào lịch)» → `/review/:id/extra` cạnh «Bắt đầu ôn tập», cộng đoạn giải thích dưới header. Không hiện khi còn due hôm nay hoặc hết từ đang học chưa đến hạn. **Tốt nghiệp deck:** `isDeckGraduated` = `totalWords > 0` AND every word enrolled AND every word «Đã thuộc» (mọi từ trong deck đã enroll và đều `interval_days >= 21` — không chỉ “từ đã enroll đều thuộc” khi còn từ chưa học). Khi true: đoạn muted «Chúc mừng! Bạn đã tốt nghiệp toàn bộ deck này…» + Button secondary «Học lại từ đầu» (sau «Sửa»). **Reset:** `window.confirm` (không hoàn tác); DELETE toàn bộ `user_vocab_progress` của user trên các `vocab_item_id` của deck (giữ nguyên `vocab_items` và `decks.active_pool_size`); refetch progress tại chỗ; lỗi hiện `actionError` trên trang. Non-owner gõ URL: thông báo không quyền + link `/preview`, không lộ số liệu.
- **Tổng kết Tổng (trang chủ):** Done (2026-09-17; UI järvi 2026-09-19; việc hôm nay 2026-09-24). `/` (`HomePage` trong `AppLayout`) sau login, khi user có ≥ 1 deck sở hữu: khối viền **Việc hôm nay** thay hero số «Đến hạn hôm nay» + nút Ôn tập + dòng mix (nav Ôn tập → `/review` giữ). Dưới khối: lưới 6 số **chỉ deck sở hữu** (tổng deck, tổng từ, đã học / chưa học, đã thuộc / đang học) — không đổi. Không tính deck public người khác chưa Clone. No streak and no study time; study days are shown in the «Tiến độ học» block (next bullet). **Hàng việc:** mỗi deck sở hữu tối đa một hàng, cả hàng là `<Link>` → `/decks/{id}`; indicator check không tương tác (`<span role="img">` «Đã xong» / «Chưa xong», không button/input). `dueCount > 0` (progress deck đó, `due_date <= hôm nay` qua `todayLocalIsoDate()`): chưa xong; title tên deck; subtitle «{n} từ đến hạn». `dueCount === 0` và có ≥ 1 progress deck đó `last_reviewed_at` thuộc ngày lịch **local** hôm nay (lọc `.gte('last_reviewed_at', localMidnightIso)`, `localMidnightIso = new Date(y, m, d, 0, 0, 0, 0).toISOString()` — không so prefix UTC): đã xong; title muted gạch ngang; subtitle «Xong hôm nay»; indicator xanh có dấu check. Deck khác: không hàng. Thứ tự: chưa xong trước (`dueCount` giảm, hòa `created_at` tăng), rồi hàng đã xong. **Gợi ý:** chỉ khi `totalDueRemaining` (tổng `dueCount` deck sở hữu) `<= LOW_WORK_THRESHOLD` (hằng 10 trên `HomePage`). Tìm deck sở hữu đầu theo `created_at` tăng, `vocab_items` count > 0, **zero** `user_vocab_progress` (query rẻ `id` + `vocab_items!inner(deck_id)`, `.eq` deck, `.limit(1)`, tuần tự, chỉ khi đủ điều kiện gợi ý, dừng ở match đầu). Có: «Bắt đầu học: {tên}» → `/decks/{id}`. Không: «Tìm deck công khai để học» → `/decks?tab=public`. Hàng gợi ý không indicator, nhẹ hơn hàng việc. Không có hàng việc: «Hôm nay không còn từ nào đến hạn.» phía trên gợi ý. Chưa có deck → empty cũ: «Chưa có deck nào.» + dòng phụ file (`từ tiếng Phần Lan;nghĩa`) + `<Link>` «Tạo deck mới» (`/decks/new`). Header chung (`AppLayout`: Decks, Ôn tập, ThemeToggle, Đăng xuất) trên các route deck **và** `/review`, `/review/:deckId`, `/review/:deckId/extra`, `/practice/:deckId`, `/practice-file`. Không hiện email trên header.
- **Study progress «Tiến độ học» (home page):** Done (2026-12-30). Below the six counts, only the signed-in user's own numbers, from progress rows and `study_log` (every query filters by user id). Loads separately, so a failure does not break the rest of the page.
  - Totals: new words and reviews in the last 7 days (today included) against the 7 before; days studied in the last 30. The previous 7 days show «chưa đủ dữ liệu» until the log reaches back over all of them.
  - Weekly chart (Monday weeks, at most 8, none before the first log entry) with a table view.
  - Per started deck: share started («Đã học»), remembered («Đã nhớ») and learned («Đã thuộc») with a three-step meter; words left at each level; expected dates for starting the last new word, remembering them all and learning them all.
  - A closed disclosure «Đã học, đã nhớ, đã thuộc là gì?» explains the levels, gives an example, says why a word can drop a level, how the dates are estimated, and that 21 days is a convention, not a guarantee.
  - Forecast: the deck is played forward from its current cards with the new-word rule and the app scheduler, with the daily number that applies from tomorrow, at the study rate of the last 14 whole days, assuming 80% of reviews are right first time. It assumes each study day finishes full sessions of up to 20 words. «Remembered them all» and «learned them all» mean every word has been at 7 or 21 days at least once. «Chưa đủ dữ liệu» when the deck's first log entry in the last 28 days is under 7 days old; no date when the deck was not studied (including pauses longer than 28 days), or got no new word, in the last 14 days; «Hơn 3 năm nữa» beyond the horizon.
  - A «review» is one word on one day: the log keeps one entry per word per day and only for scheduled reviews. No history exists for study time, accuracy or past mastery, so none is shown.
- **Cap phiên ôn deck / mix:** Done (deck 2026-09-24; mix 2026-09-25). `/review/:deckId` (không extra) lấy tối đa `DECK_SESSION_LIMIT` (20) dòng due (`due_date` tăng, hòa `id`). Mix `/review` lấy tối đa `MIX_SESSION_LIMIT` (30) cùng order; **không** cân bằng theo deck, **không** chọn deck trong mix. Leftover **giữ** `due_date` — không dời lịch. In a deck session, today's unreviewed new words (`review_count = 0` and `due_date` on or after the device date at the start of the Helsinki day) take their places first, up to 20; the longest overdue words fill the rest (`src/lib/deckSession.ts`). Extra giữ `.limit(20)` inline riêng. Enroll Active Pool không đổi.
- **Session Summary:** Done (2026-09-16; UI järvi Đợt A 2026-09-19; Ôn tiếp deck 2026-09-24; Ôn tiếp mix 2026-09-25). Khi `pageState === 'done'`: số từ đã ôn, thời gian (`Date.now() - sessionStartTime`, không trừ idle), đếm 3 mức SRS theo `wrongCount` (Nhớ dễ = 0 / Nhớ = 1 / Quên ≥ 2), lưới 3 ô, VocabTable «Từ cần chú ý» nếu có từ Quên (không render bảng khi rỗng). Trên `/review/:deckId` hiện «Có N từ mới…» nếu `enrolledCount > 0`; mix `/review` không hiện dòng đó. Extra `/review/:deckId/extra`: không dòng từ mới, không ngày ôn kế, dòng muted «Phiên này chỉ để luyện tập. Lịch ôn không đổi.» (wrongCount / bảng quên vẫn tính trong memory). Deck hoặc mix (không extra) khi `remainingDue > 0`: dòng tổng bỏ «hôm nay», thêm «Còn N từ đến hạn hôm nay.», Button primary «Ôn tiếp» gọi `startReview`; «Về trang chủ» / «Xem decks» chuyển secondary. Extra / không leftover: hai Link «Về trang chủ» / «Xem decks» như cũ.
- **Setup Review:** Mix: «Tất cả từ đang đến hạn» + «Chỉ ôn các từ đến hạn trong mọi deck (tối đa 30 từ mỗi phiên), không thêm từ mới…». Deck: «Deck: {name}» + «Ôn các từ đến hạn của deck này (tối đa 20 từ mỗi phiên) và tự thêm từ mới…». Extra: badge «Ôn thêm, không tính vào lịch» + «Luyện các từ đang học chưa đến hạn…». Không hiện số due/enroll. Gợi ý phím setup `hidden sm:block`.
- **Ôn thêm (extra, một deck):** Done (2026-09-23). Route `/review/:deckId/extra` (không query string). Owner + scope deck như `/review/:deckId`. Không `enrollActivePool`. Fetch tối đa 20 dòng `interval_days < 21` AND `due_date > today`, `due_date` tăng dần. Cùng UI gõ chữ / MCQ / queue / feedback / done. **Không ghi DB** (`persistCard` bỏ qua; `saving` không phụ thuộc UPDATE). 0 hàng → empty «Không còn từ nào để ôn thêm.» + link về deck. Badge extra trên setup và lúc ôn. Không đổi hành vi mix / deck.
- **Preview người khác:** dưới header «Clone tạo một bản sao riêng tư cho bạn. Tiến độ học không được sao chép.»
- **Số từ học cùng lúc (DeckForm):** «Mỗi lần vào ôn deck, hệ thống thêm từ mới cho đủ số này. Từ có lịch ôn cách từ 7 ngày trở lên nhường chỗ cho từ mới. Khi còn hơn 30 từ đến hạn thì chưa thêm.» Then the «Số từ mới mỗi ngày» select with its own hint. Edit thêm: «Đổi số này không xóa từ đang học…»

---

## 4. Hệ thống cấp độ học (Level system)

Level thuộc về **từng từ** (`vocab_item`), không phải cả deck. Trong một deck, các từ có thể ở level khác nhau tùy tốc độ học.

### Level 1 (scope hiện tại) — Nhận diện + Recall qua SRS

Chính là thuật toán đã chốt và implement ở T1.5 — **không thiết kế lại**, chỉ đổi nguồn dữ liệu từ unit sang deck. Chi tiết công thức: `DECISIONS.md` (entry “Thuật toán SRS: SM-2 rút gọn 3 mức…”); code: `src/lib/srs.ts` (`classifyAttempt`, `computeNextReview`). Queue trong phiên: `src/lib/session.ts` (`applyWrong` debt 3/2/1, `advanceSession` reinsert cách N). Màn học hỏi theo ba hình thức (xem dưới); `ReviewPage` không đọc `meaning_language` để chọn chiều hỏi.

- Cơ chế 2 tầng: retry queue trong session (sai không ghi DB) + `persistCard` UPDATE đúng 1 lần khi từ trả đúng lần cuối trong session; trên `/review/:deckId`, `enrollActivePool` INSERT từ mới lúc bắt đầu phiên (trước khi trả lời). Extra `/review/:deckId/extra` không enroll và không `persistCard`.
- 3 mức tự động theo `wrong_count`: Nhớ dễ (`0` → `easy`) / Nhớ (`1` → `good`) / Quên (`>=2` → `forgot`).
- Điều kiện “sẵn sàng lên Level 2” (3 lần đúng liên tiếp trong SRS): **chưa triển khai / roadmap** — không có cột hay logic trong code.
- Ba hình thức hỏi (setup tick, ít nhất một): **Gõ chữ** (hiện nghĩa → gõ từ Phần); **Trắc nghiệm chọn nghĩa** (hiện từ Phần → 4 đáp án nghĩa); **Trắc nghiệm chọn từ** (hiện nghĩa → 4 đáp án từ Phần). Trọng số chọn hình thức: gõ = 2, mỗi loại MCQ = 1 (cả ba bật → ~50/25/25; chuẩn hóa theo tick bật). Fallback về gõ chữ khi không đủ 3 distractor (`pickMcqOptions` trả `null`).
- **HUD màn làm bài** (Review mix/deck/extra và FilePractice): «Câu X / Y» (X = số lần present, kể cả reinsert; Y = plannedAttempts — khởi tạo = số từ phiên, tăng theo debt 3/2/1 khi sai), số đúng, số sai, đồng hồ live. Cập nhật lúc bấm Tiếp (đóng băng khi xem feedback); thuần hiển thị — không đụng SRS/persist.
- **Tự luyện file tự do (F-07):** Done (2026-09-28). Route `/practice-file` (`FilePracticePage` trong `AppLayout`). Upload file `từ_phần;nghĩa` (`parseDeckFile`), chọn số từ, luyện tạm với cùng hỏi/đáp + D1 (`lib/session`) — **không** ghi `decks` / `vocab_items` / `user_vocab_progress`. Nút success «Luyện file tự do» trên header `/decks`. Lỗi parse hiện danh sách có số dòng, tối đa 20 lỗi đầu.
- **Màn học (UI järvi Đợt B 2026-09-19; HUD 2026-09-28):** tiến độ `{đã xong} / {tổng phiên} từ` derived (`completedCards.length` và `queue.length`) cạnh HUD lượt. Gợi ý phím (chỉ `sm+`, `aria-hidden`): Enter để trả lời / A–D / Enter để tiếp tục — không đổi logic phím.
- **Phím tắt lúc ôn** (`pageState === 'reviewing'`): Gõ chữ — Enter submit form (lần 1), Enter lần 2 (đã có feedback) → câu tiếp. MCQ — A/B/C/D chọn + submit ngay; Enter sau feedback → câu tiếp. Chuột (radio / Trả lời / Tiếp theo) vẫn dùng được. Không áp dụng ở setup/done/error/empty.

### Level 2 (đang mở — Task 5)

Recall chủ động + bài tập sinh AI (`fill_blank`, `mcq`) gắn `vocab_item`.

**Ghi chú (2026-09-21):** Ranh giới L1 / L2 vẫn **mờ** trên UI ôn SRS. `user_vocab_progress` **không** có cột level.

**Task 5 bước 1/4 (schema only, 2026-09-26):** Done trên repo — migration `20260926_010_exercise_generation.sql` + `schema.sql` v0.3.0. Thêm `profiles.is_admin`, `profiles.daily_exercise_quota`; bảng `exercise_quota_usage` (quota sinh bài theo ngày); bảng `generated_exercises` (`fill_blank` | `mcq`, `content` jsonb, `times_shown`, `cooldown_until`). Types trong `src/types/database.ts`. migration applied trên Supabase.

**Task 5 bước 2/4 (Worker API, 2026-09-26; `exclude_ids` 2026-11-16):** Done trên repo — `worker/index.ts` + `wrangler.jsonc` `main` + `ASSETS` / `run_worker_first: ["/api/*"]`. `POST /api/generate-exercise` (Bearer Supabase access token): verify user → check secrets → validate → lấy bài từ pool (tăng `times_shown`, cooldown sau 5 lần) hoặc sinh Claude (quota Hướng B) → `{ exercise: { id, exercise_type, content } }`. Body có thể kèm `exclude_ids` (tối đa 50 UUID; rỗng hoặc không gửi = như cũ). Khi có danh sách: pool trừ các id đó; hết câu thì sinh mới; không sinh được (hết quota, Claude lỗi/billing, insert fail) thì dùng lại một id trong danh sách, cùng từ + loại, `times_shown` thấp nhất, bỏ cooldown lúc chọn, vẫn bump. Mã lỗi: `unauthorized`, `server_misconfigured`, `invalid_request`, `quota_exceeded`, `vocab_item_not_found`, `generation_failed`, `generation_unavailable`, `internal_error`, `not_found`. Owner set secrets (`wrangler secret put`) rồi test curl trước khi UI luyện tập.

**Task 5 bước 3/4 (UI admin, 2026-09-27):** Done trên repo — `AdminRoute` + `AdminPage` tại `/admin` (trong `AppLayout`). Admin thấy link «Admin» trên nav. Bảng mọi `profiles`: email, `daily_exercise_quota` (sửa inline, lưu khi blur, validate ≥ 0), `is_admin` (checkbox inline). Tìm kiếm email client-side. Non-admin gõ URL → redirect `/`. RLS UPDATE profiles vẫn chỉ `public.is_admin()`.

**Task 5 bước 4/4 (UI luyện tập Level 2, 2026-09-27; layout AppLayout 2026-09-28; nợ + loại câu 2026-11-16):** Done trên repo — `/practice/:deckId` (`PracticePage` trong `AppLayout`, form `max-w-xl`). Owner-only. Chọn từ: `interval_days >= 3`, ưu tiên tổng `times_shown` (mọi `generated_exercises` của từ) thấp nhất, cap `PRACTICE_SESSION_LIMIT` (20). Lần đầu mỗi từ random `fill_blank`|`mcq`. Sai thì nợ 3/2/1 như Level 1 (`src/lib/practiceSession.ts`, gap lấy `computeReinsertGap`), mẻ loại câu của lần sai có `fill_blank` (lần 3+ chỉ `fill_blank`); hiện đáp án sau mọi lần sai. Hết nợ và đúng thì sang từ khác. Không ghi SRS. Tiến độ đếm từ đã xong / số từ ban đầu. Từ khó: `totalWrong >= 2`. Empty copy khi 0 từ đủ điều kiện. Nút «Luyện tập» trên `DeckDetailPage`. Helper `src/lib/generateExercise.ts` (gửi `exclude_ids` các câu đã hiện trong phiên). **Task 5 hoàn tất trên repo** (010 applied; secrets Worker do owner cấu hình runtime).

### Level 3 (tương lai — không build giai đoạn này)

Ngữ cảnh: đọc câu/đoạn có chỗ trống chứa từ. Cần Ollama local (`qwen3.5:9b`) để sinh nội dung.

### Level 4 (tương lai — không build giai đoạn này)

Vận dụng viết tự do, cần AI chấm bài. Ollama local hiện có (`qwen3.5:9b`, `gemma4:e4b`, `deepseek-r1:7b`, `qwen2.5:latest`, `qwen2.5-coder:7b`, `llama3.1:8b`) **không** đủ độ tin cậy để chấm viết tiếng Phần Lan tự do — khi tới giai đoạn này cần cân nhắc Claude API (Haiku).

---

## 5. Negative scope — Cố ý không làm ở giai đoạn này

- Bỏ hẳn khái niệm “unit sách” / `book_code` / kappale làm trung tâm
- Bỏ hẳn bảng `exercises` và toàn bộ F-06 (chấm mcq/fill_blank theo cấu trúc sách)
- Không build Level 3 / 4 (roadmap). Level 2 (Task 5): schema + Worker + UI admin + UI `/practice` trên repo.
- Không dùng AI / Ollama ở bất kỳ đâu trong Level 1 (parse deck và chấm Level 1 đều thuần code)
- Không mô phỏng format đề thi YKI (không audio, không đọc/viết theo chuẩn thi chính thức) — hướng đã cân nhắc và loại bỏ

---

## 6. Việc tái sử dụng từ Muisti v1

- Giữ: Supabase Auth, RLS pattern, Vite + React + TypeScript, Cloudflare Pages, `src/lib/srs.ts` (SM-2 rút gọn), ReviewPage + retry queue, cấu trúc cốt lõi bảng `user_vocab_progress`.
- 377 từ Unit 1+2 SM2: **ngoài phạm vi project** — user tự upload nếu cần; không còn todo / seed trong repo.

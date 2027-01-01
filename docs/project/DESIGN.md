# UI rules

One web app for phone and desktop. These rules extend the existing identity (lake blue-grey accent,
moss green for success, Inter, flat surfaces with thin borders). UI text is Vietnamese.

## Colour

- Use the tokens in `src/index.css` only. No raw hex values in components. Every colour has a dark pair.
- Accent: the main action, links and the current section. Success: learned and graduated states.
  Danger: errors and destructive actions. Muted: secondary text, never for the main content.
- Text contrast is at least 4.5:1. On the lighter dark-mode fills, button text uses `--color-bg-dark`.
- Colour never carries meaning alone; keep the word next to it.

## Type

- Root size is 18px. Page title `h1` (1.5rem), section title `h2` (1.125rem), body text, `text-sm`
  for secondary text, `text-xs` only for labels and captions. Weights 400, 500 and 600.

## Spacing and layout

- Tailwind steps 2, 3, 4, 6, 8, 10. Inside a card 4; between sections 8 to 10.
- The page frame is `max-w-5xl`. Lists and dashboards use two columns from `lg`. Forms stay at
  `max-w-lg` and study sessions at `max-w-xl`, both centred.
- No horizontal scroll at 390px. User text gets `wrap-anywhere`; tables use `table-fixed`.

## Controls

- Touch targets are at least 44 by 44px. Buttons, fields, selects, summaries and checkbox or radio
  labels get this from `src/index.css`; a link that acts as a control adds `min-h-[44px]`.
- One primary button per screen. Other actions are secondary; rarely used ones go behind a
  disclosure. Destructive actions use danger and ask for confirmation.
- Use `Button`, or `buttonPrimaryClassName` and friends for links.
- Keyboard focus is always visible. Transitions stay short and respect reduced motion.

## Cards

- `cardClassName`: one thin border, `rounded-base`, surface background, no shadow.
  Cards group one thing (a deck, today's work). Do not nest them.

## States

- Loading: `LoadingState`. Keep the title and the parts already known on screen.
- Empty: `EmptyState` with one sentence and the next step.
- Error: `ErrorState` or `role="alert"` text next to the failed control, with a way to try again.
- Saving: disable the control and name what is happening on it ("Đang lưu…").

## Words

- Say what the learner can do next. Move explanations of the scheduling rules behind a disclosure.

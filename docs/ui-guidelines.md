# UI guidelines

Read this before adding or changing a screen. The full background is in `docs/ui-redesign-plan.md`; this page is the short version.

## The look

Quiet and text-first. The screen should read like a well-kept ledger, not a marketing page.

- **Colour.** Navy (`brand`) does the work: primary buttons, links, selected state. Gold (`accent`) is used sparingly: the active tab underline, badge counts, the focus outline on fields. Buttons, links, chips and tabs get a navy focus outline, which shows on white. The page sits on sand (`canvas`), content on white (`surface`).
- **Light and dark.** Light is the default for everyone, whatever the phone or computer is set to; dark is a choice in Settings (`hooks/useTheme.js`), kept on the device. Both use the same token names, so never write a `dark:` class or read `prefers-color-scheme`: use the right token and check the screen in both. The component review page (`/?ui`) has a switch.
- **Type.** DM Sans, self-hosted. Weights 400, 500 and 600 only. Sizes `text-xs`, `text-sm`, `text-base`, `text-xl`, `text-2xl`.
- **Shape.** Two radii: `rounded-control` (8px, inputs, buttons, badges) and `rounded-card` (12px, cards, dialogs). `rounded-full` for avatars and dots.
- **Depth.** Cards use a border, not a shadow. Only things that float get a shadow: `shadow-popover` (menus, pickers, toasts) and `shadow-dialog`.
- **Never:** gradients, emoji or arrow glyphs as icons, uppercase or letter-spaced labels, `font-bold` or heavier, backdrop blur, raw palette classes such as `bg-blue-600`, arbitrary `text-[13px]` or `z-[999]`.

ESLint enforces the "never" list on every string in `src/`. If lint flags a class, use the token or component instead of silencing it.

## Tokens

All defined in `frontend/src/index.css`: light values under `@theme`, dark ones in the `data-theme="dark"` block. A new colour needs both.

| Use | Classes |
|---|---|
| Backgrounds | `bg-canvas` (page), `bg-surface` (cards, sidebar, dialogs), `bg-sunken` (table header, hover row) |
| Text | `text-fg`, `text-fg-muted`, `text-fg-subtle` (all pass 4.5:1) |
| Lines | `border-line`, `border-line-strong` |
| Brand | `bg-brand`, `hover:bg-brand-hover`, `bg-brand-subtle`, `text-on-brand` |
| Accent | `bg-accent` with `text-on-accent`, `bg-accent-subtle` with `text-accent-ink` |
| Status | `text-success` / `bg-success-subtle`, same for `info`, `warning`, `danger` |
| Behind dialogs | `bg-scrim` |
| Charts | `chart-1`, `chart-2`, `chart-3` (checked for colour-blind separation; charts keep a legend and a table view) |
| Layers | `z-10` sticky bars, `z-40` overlays and dialogs, `z-50` popovers and toasts |
| Motion | `animate-fade-in`, `animate-pop-in`, `animate-sheet-in`, `animate-drawer-in`, overlays only, always with `motion-reduce:animate-none` |

## Components

Screens import from `src/ui` (the barrel `ui/index.js`) and nowhere else in that folder.

| Need | Use |
|---|---|
| Page title and actions | `PageHeader` |
| Grouped content | `Card`, `CardHeader`, `CardBody`, `CardFooter` |
| Numbers at the top of a page | `StatGroup` with `Stat`. Give a `Stat` `onClick` and `selected` when tapping it should filter or sort what is below. Add `dense` to both for four one-word counters that should stay in one row on phones (the agent's leads list). |
| Buttons | `Button` (primary, secondary, ghost, accent, danger, dangerOutline), `IconButton` (needs `label`) |
| Form fields | `Field` around `Input`, `PasswordInput`, `Textarea`, `Select`; `Checkbox`. `Field` connects the label, hint and error for you. |
| Picking from a long list (agents, managers) | `Combobox`. It only draws 50 matches, so it stays fast with hundreds of people. Give it `onCreate` when people may type a choice that isn't there yet: it offers "Add “…”" and ignores capitals, so an existing spelling is reused (employer names, `roles/customers/EmployerPicker.jsx`). |
| Lists of records | `DataTable`: a table from `md` up, stacked rows below. Columns can be `sortable`, `numeric`, `wide`, `hideOnMobile`, and `shrink` for a name or email that should be cut short before a tight table scrolls sideways (`Person` takes `shrink` too). A column that says when something last happened is `numeric` (lined up on the right, newest first), shown short with `formatLast` and in full with `formatWhen` on hover. Pass `expand` for rows that open to show more (a manager's agents). Add `Pagination` for long lists. |
| Switching views | `Tabs` (sections of a page), `SegmentedControl` (two or three modes), `FilterChips` (filters with counts; turns into one dropdown by itself whenever the chips don't all fit) |
| Status of a lead, customer or web lead | `StatusBadge` with `kind`. Labels and tones live in `ui/status.js`. |
| Status colour anywhere else | Pass the status's tone (`getStatusMeta(kind, status).tone`): `tone` on a status `Select` and on a `FilterChips` option gives the outline and soft halo; `tint` on a `Stat` that counts one status gives the pale cell; `tone` on a `DataTable` column that counts one status gives a faded wash down the column, and on phones a strip of tinted cells in each row; `tone` on a `SegmentedControl` option colours its label, and its cell while chosen (the WhatsApp or SMS switch on a lead); `tone` on a `Button` gives the pale fill, edge and label to the one action that sets that status (Send promo script); `TONE_BAR` gives a chart bar its colour. Colours are in `ui/tones.js` and `index.css`. Never colour a status by hand, and never tint a whole row. |
| Messages on the page | `Banner` (info, success, warning, danger) |
| Short confirmation after an action | `toast` from `sonner` |
| An action that can be reversed | Just do it, then `useUndoToast()`: a confirmation with Undo that writes back the exact previous values. Give repeated actions an `id` so toasts replace each other. |
| Asking "are you sure" | `useConfirm()` (destructive wording turns the button red). `confirm(message, { word: t('confirm.deleteWord') })` makes the person type DELETE first; use it for bulk deletes. Or `ConfirmDialog`. |
| Anything that pops up | `Dialog` (becomes a bottom sheet on phones) or `Menu`. `placement="side"` makes a panel on the right for looking at one record over its list. Dialogs return focus to whatever opened them. Never a hand-built `fixed inset-0` overlay. |
| Nothing to show / still loading | `EmptyState`, `Skeleton`, `PageSkeleton`. Never "Loading..." text. |
| A guided walk through a screen | `Tour`: dims the page, lights one item per step and explains it, with Back, Next and Skip. Mark what a step points at with `data-tour="…"` (nav items take `tour` in AppShell). A tour only points: nothing underneath can be pressed while it is open. The agents' tour is `roles/staff/AgentTour.jsx`. |

To see every component in every state, run the dev server and open `/?ui`. It needs no Supabase credentials and is not in the production build.

## Words

- Every visible string goes through `t()` from `src/i18n/useT`, with English and Bahasa Melayu in `src/i18n/strings.js`. Add a `key.one` entry when the singular reads differently ("1 file" vs "2 files").
- Sentence case everywhere. Plain words: "Numbers", "Take back", "Couldn't save the note". Say what happened and what to do next.
- New BM text should be read by a native speaker before it ships.
- `npm run check:strings` catches duplicate keys and keys missing from BM.

## Phones

Agents work on phones all day, and admins and managers use both. Every screen is checked at 375px wide.

- Tap targets at least 44px on phones (`Button size="lg"` for the main action).
- `DataTable` handles the phone layout; don't build a second mobile list.
- Agents get bottom tabs; everyone else gets the slide-in menu.
- The app can be installed and then runs full screen, so nothing but us keeps it clear of an iPhone's notch and home indicator. Anything fixed to the bottom or a side of the screen needs `env(safe-area-inset-*)` padding there, as the bottom tabs, `Dialog` and the slide-in menu have.
- Every role has a Settings page (`roles/shared/SettingsPage.jsx`) in sections (`SettingsSection`): Account, This device (installing the app, and notifications for everyone but general managers), Messages (WhatsApp app and birthday greeting for agents, managers and admins; agents also get their own lead scripts), Display (language, light or dark, text size), Help, then Sign out. Text size sets the root font size, so size things in rem (Tailwind's defaults) and they scale with it. The profile button only links to Settings and signs out. Agents' bottom bar stays at three tabs: a nav item with `tab: false` shows in the sidebar but not there.

## Accessibility

- Every control has a name: `Field` gives inputs a label, `IconButton` requires `label`, a hidden file input gets `aria-label`.
- Focus is always visible. Don't remove outlines; in Tailwind v4 don't combine `outline-none` with `focus-visible:outline-2`.
- Dialogs and menus come from Radix, which handles focus and Escape.
- Links look like links (underlined), and colour is never the only signal: badges have text, charts have a legend.

## Behaviour

This was a redesign of the interface, not of how the app works. In particular:

- Tapping **Call** marks the lead **Called**. Sending WhatsApp or SMS marks it too. These have no Undo; picking a status by hand does.
- Scripts and birthday greetings are saved to the person's account (`message_scripts`), with a copy on the device for speed and for when the connection drops; `hooks/useMyScript.js` is the only place that reads or writes them. The first time a device sees the account, a script saved on it before moves across unless the account already has one. The promo scripts and standard greeting are the company's, set by an admin on the Scripts page; with nothing set they are the originals in `roles/staff/scripts.js` and `alerts.wishesText`.
- An import never creates a second copy of a number: `leads.phone_number` is unique across everyone's pools, whoever holds the number. Before saving, `locate_phones` says which numbers are already in and broadly where (your pool, with agents, the admin pool, other teams), and the import says so. It only ever gives that one word per number, never whose pool or which agent.
- Lead notes save on their own when the box loses focus, but only if the text changed, because every save puts the lead back in the admin and manager review queue.
- The agents' tour starts by itself once per device for an agent with no worked numbers, after the sign-in prompt, and again from Settings, Help, Show me around. Inside a number it uses a practice number (`PracticeLeadPanel`) that saves nothing, so the tour never changes a status or the team's counts. When a screen it points at changes, check the tour still finds its marks.
- Notifications are turned on per device in Settings, This device (`hooks/usePush.js`). Handing out numbers sends one for the whole hand-out, not one per batch (`notifyNumbers`), and a daily database job sends the morning one at 9:00. Both go through `supabase/functions/notify`, which has the wording in `messages.ts`. They stop on a device when its owner signs out and start again when the same person signs back in.
- `public/sw.js` only shows notifications and opens the app. Don't add caching to it: people could be left on an old version.
- Only admins move agents between managers. Managers can't, by the owner's decision.
- Retired statuses (`Thinking`, `Called (No Answer)`) still exist in the data. They are display aliases in `ui/status.js`. Don't rewrite rows without the owner's say-so.

## Before you push

From `frontend/`:

```
npm run lint            # includes the styling guardrail
npm run check:strings   # translations
npm run ui:audit        # styling metrics; all should be on target
npx vite build
```

To look at real screens without touching the live database, start a dev server against the fake backend and shoot every role at 375px and 1280px:

```
VITE_SUPABASE_URL=http://fake.supabase.test VITE_SUPABASE_ANON_KEY=fake npx vite --port 5174 --strictPort
npm run screens -- <out-dir> [role] [paths] [en|ms]
```

Then open the screenshots and look at them.

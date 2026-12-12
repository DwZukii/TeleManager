# TeleManager

Telemarketing CRM for one sales team: agents call leads, managers and admins hand out numbers and track the work. React 19 + Vite + Tailwind v4 in `frontend/`, Supabase for data and auth, deployed on Vercel.

## Rules

- `main` is what live users get. Work on a branch and let the owner review before anything is merged.
- Don't change database rows or schema without asking the owner first.
- In `profiles`, only an admin can change `role`, `email`, `manager_email` or `general_manager_email` (database trigger `profiles_protect_identity`). Everyone else can save only their own name and contact number, and a manager their agents' names. A screen that lets a non-admin change anything else will be refused by the database.
- Scripts (WhatsApp, SMS, birthday greeting) live in `message_scripts` (set up by `docs/database/2026-10-21-message-scripts.sql`): a person reads and changes only their own, everyone reads the company's (`owner = 'company'`), and an admin reads everyone's but changes only the company's.
- Accounts are made only by the `create-user` Edge Function (`supabase/functions/create-user`): an admin makes any role, a manager only agents on their own team. Public sign-up is off, so don't call `auth.signUp`. A login with no staff role can do nothing (`docs/database/2026-11-05-staff-only-access.sql`); a new database function or table rule should keep it that way.
- Notifications (web push) go out only through the `notify` Edge Function (`supabase/functions/notify`; tables and the daily job in `docs/database/2026-12-12-push-notifications.sql`). They show on lock screens, so never put a customer's name or number in one.
- When an agent last worked is in `agent_activity` (`docs/database/2026-12-13-agent-activity.sql`), kept by a trigger that counts only changes agents make to their own numbers. Performance lists the latest first. Don't use `leads.updated_at` for that: handing out numbers and marking notes as reviewed change it too.
- Keep behaviour as it is unless asked. Tapping Call marks a lead "Called"; that is how the team's numbers are counted.

## UI

Read `docs/ui-guidelines.md` before adding or changing a screen. In short: build screens from the kit in `frontend/src/ui` (import from `src/ui`), use the colour and shape tokens in `frontend/src/index.css`, put every visible string through `t()` with English and Bahasa Melayu in `frontend/src/i18n/strings.js`, and check the result at 375px and 1280px. Don't invent new styles; ESLint will flag most of the ways that goes wrong.

## Layout

- `frontend/src/App.jsx`: session, role lookup, and which role app to load.
- `frontend/src/roles/<Role>App.jsx`: each role's routes. Screens live in `roles/staff`, `roles/manager`, `roles/admin`, `roles/gm`, with shared ones in `roles/shared` and `roles/customers`.
- `frontend/src/shell/`: the app frame, user menu and account dialogs.
- `frontend/src/hooks/`: data loading with React Query.
- `docs/ui-redesign-plan.md`: why the UI looks the way it does, decisions made, and progress.

## Checks

From `frontend/`: `npm run lint`, `npm run check:strings`, `npm run ui:audit`, `npx vite build`. `npm run screens` screenshots every role against a fake backend (see `scripts/screens/shoot.mjs`), so screens can be checked without touching live data.

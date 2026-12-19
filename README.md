# Bark by Supertails

Bark is Supertails’ internal operations workspace for team coordination and clinic services. It brings staff workflows, clinic references, customer bookings, escalations, team communications, and administration into one role-aware web app.

The app is a TypeScript monorepo: a React single-page application, an Express REST API, and a PostgreSQL database. The API is the authority for identity, access checks, and persisted operational records. Google Sheets provide selected live data feeds and workbooks that Bark synchronizes with.

<img width="1600" height="864" alt="Bark application screenshot" src="https://github.com/user-attachments/assets/e6d50e28-61de-48ca-a0e4-83fa9ad26d52" />

## What’s in the app

### Team workspace

- **Home:** operational summary and daily booking snapshot, agent productivity, goals, and links into team workflows.
- **Global search:** find accessible app sections and records from the app header.
- **Bookings and Calendar:** staff booking queue, clinic bookings, shared scheduling, and calendar event management.
- **Escalations:** create, assign, update, comment on, and resolve operational issues. The escalation form routes Clinic Sales and Clinic Ops issues; bug reporting retains product areas such as Ameyo and Nugget. Feature requests and bug reports have their own issue type and reporting flow.
- **Issue analytics:** reports on escalations, feature requests, and bugs, with a link to the shared reporting workbook.
- **Notice Board:** publish time-limited notices, comment, and record staff acknowledgements.
- **Team Email:** prepare drafts, choose recipients, and send team email through the connected shared Gmail account.
- **Guide:** searchable service and package information, clinic points of contact, clinic locations, discounts, and a Bengaluru clinic finder.
- **Leaderboard and Agent Stats:** month-to-date results and team performance views. Live productivity and monthly show data are sourced from the CX Clinic Dashboard workbook.

### Pawcare workspace

- **Booking and Appointments:** customer and pet context, package visibility, booking, and appointment operations.
- **Quote generator:** create clinic service estimates using the synchronized service catalog and clinic pricing.
- **Clinic Chat:** clinic team conversations.
- **Diagnostics:** searchable laboratory, procedure, and vaccination data from the clinic pricing workbook.
- **Pharmacy:** currently a placeholder module.

### Admin Control Center

Administrators can manage user records, roles and access, agent goals, bulk actions, escalation and issue reporting, service and price configuration, module visibility, and audit history. Module visibility can be configured for the company or by role. It controls navigation and route availability; it does not replace backend permissions.

## Technology and architecture

| Layer | Technology | Responsibility |
| --- | --- | --- |
| Web client | React 19, TypeScript, Vite 6, Tailwind CSS 4 | App shell, pages, forms, and client-side data presentation |
| Routing | React Router 7 | Page navigation and protected routes |
| API | Node.js, Express 5, TypeScript | Authentication, authorization, validation, business rules, and integrations |
| Database | PostgreSQL 16 | Users, access control, bookings, escalations, notices, email drafts, catalog, and audit records |
| Database toolkit | Drizzle ORM and committed SQL migrations | Typed schema, queries, and forward migrations |
| Validation | Zod | Environment and request validation |
| Email | Gmail API over HTTPS; SMTP for configured operational email | Team email and escalation notifications use the connected shared Gmail mailbox; password-reset and other SMTP flows use configured SMTP credentials |
| External data | Google Sheets API and published sheet exports | Pricing synchronization, issue workbook synchronization, CX productivity data, and diagnostics reference data |
| Clinic map | Leaflet and OpenStreetMap tiles | Searchable map of clinic locations |

Bark is a modular monolith: one repository and one API process, divided into feature modules. The browser calls the API under `/api`; in production the API process also serves the built frontend. The API’s `/api/health` endpoint reports whether the process is responding.

## Repository map

```text
src/
  app/                 Router and application providers
  auth/                Client auth context and API/mock adapters
  components/          Shared UI, layout, dashboard, and onboarding components
  features/            Escalation, dashboard, calendar, guide, and Pawcare features
  modules/             Module visibility and protected module routing
  pages/               Team, Pawcare, and admin screens
  config/              Client data-source configuration
server/
  app.ts               Express middleware and route mounting
  auth/                Password, session, and permission logic
  config/              Validated server environment configuration
  db/                  Drizzle schema, database client, and seed routine
  middleware/          Request context, trusted-origin, and authentication checks
  routes/              REST API endpoints
  services/            Audit, email, Gmail, pricing, and issue-sheet integrations
shared/                Shared module and visibility definitions
drizzle/               Committed PostgreSQL migrations
scripts/               Operational scripts, including the optional Render deploy hook
tests/                 Focused unit and security guardrail tests
```

## Run locally

### Requirements

- Node.js 20 or newer
- npm
- Docker Desktop with Docker Compose, or a local PostgreSQL 16 database

### Install and configure

In PowerShell from the repository root:

```powershell
npm install
Copy-Item .env.example .env
```

Edit `.env` and set a unique `GOD_PASSWORD` with at least 14 characters before seeding. The example PostgreSQL credentials in `docker-compose.yml` are for local development only.

Start the local database and initialize it:

```powershell
docker compose up -d postgres
npm run db:migrate
npm run db:seed
```

Start the API and frontend in two separate PowerShell windows:

```powershell
npm run dev:api
```

```powershell
npm run dev
```

Open <http://localhost:5173>. The API runs on <http://127.0.0.1:3000>; Vite proxies `/api` requests to it. Sign in with the `GOD_EMAIL` and `GOD_PASSWORD` values configured before running the seed command. No default production login is provided.

`VITE_USE_MOCK_AUTH=true` explicitly opts into the legacy fixture-only demo authentication adapter. Leave it unset for the API-backed login flow. Google sign-in requires a configured Google web client ID and valid OAuth setup. An administrator must provision each user in Admin Control before Google or password sign-in; unknown Google accounts are not enrolled automatically. Google sign-in is not required for the local email/password flow.

## Environment configuration

`.env.example` documents the supported variables. Never put live credentials, OAuth secrets, app passwords, deploy-hook URLs, or encryption keys in source control.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string; required by the API and migrations. |
| `APP_ORIGIN` | Trusted browser origin and OAuth callback base; local default is `http://localhost:5173`. |
| `PORT`, `NODE_ENV`, `DATABASE_SSL`, `TRUST_PROXY`, `LOG_LEVEL` | Server runtime and deployment behavior. |
| `GOD_EMAIL`, `GOD_PASSWORD` | Optional bootstrap administrator for `npm run db:seed`; use a unique password of at least 14 characters. |
| `TEST_MANAGER_*`, `TEST_AGENT_*`, `TEST_OUTSOURCE_*` | Optional test logins; configure all three email/password pairs to create role-specific accounts at API startup. Existing test accounts are not reset. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google identity and server-side OAuth integrations. |
| `VITE_GOOGLE_CLIENT_ID` | Google Identity Services client ID embedded in the frontend build when Google sign-in is enabled. |
| `MAIL_TOKEN_ENCRYPTION_KEY` | 64-character hexadecimal key used to encrypt the shared Google mailbox refresh token at rest. Use a different key per environment. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `EMAIL_FROM` | SMTP delivery configuration for server email flows. For Gmail, use an account-specific app password, not the account’s normal password. |
| `ISSUE_TRACKER_SPREADSHEET_ID`, `ISSUE_TRACKER_SOURCE` | Issue workbook and source marker (`LOCAL` or `ONLINE`). |
| `PRICING_SPREADSHEET_ID` | Pricing workbook used by the catalog synchronizer. |
| `SESSION_COOKIE_NAME`, `SESSION_TTL_HOURS` | Session cookie name and lifetime. |
| `RENDER_DEPLOY_HOOK_URL` | Optional local-only secret for `npm run deploy:render`. Never commit it. |

Google login, Gmail sending, and Google Sheets synchronization are separate capabilities. Each needs the relevant Google Cloud API, OAuth client settings, scopes, callback URLs, and account authorization. A connection made in the local database does not authorize the Render database, and vice versa.

Test logins use the `sales-manager`, `sales-agent`, and `outsource-agent` permissions. The test manager can access team-level booking and operational data; keep its credentials restricted to intended testers.

## Data sources and synchronization

### PostgreSQL

PostgreSQL stores Bark’s operational records: users and roles, permissions and clinic grants, sessions, agent goals, services and clinic prices, customers and pets, bookings and booking history, escalations and their comments/activity/ownership, notices and acknowledgements, team email drafts/history, calendar events, notification state, settings, and audit events.

### Pricing workbook

The pricing workbook contains Grooming, Consultation, Vaccinations, Surgeries, and Diagnostics (Lab) tabs. The API imports supported catalog fields into the PostgreSQL service catalog approximately once per minute when Google OAuth and Sheets access are configured. It stores the workbook MRP as the catalog base price and keeps New to Platform, New to Business, and Clinical Repeat prices in service metadata. Diagnostic reference pages read the workbook's laboratory, procedure, surgery, and vaccination rows directly. Diagnostic imaging and package tabs are not present in the current workbook.

### Escalation and issue workbook

The issue tracker workbook records escalations, feature requests, bug reports, and their activity for reporting. Issue updates are queued in PostgreSQL and retried when Google Sheets access is temporarily unavailable. Sensitive customer phone data is excluded or masked before export. Local and online app instances authenticate separately and mark their data source separately.

### CX and diagnostics workbooks

Home productivity, monthly leaderboard, and daily booking snapshot read selected tabs in the CX Clinic Dashboard workbook. Diagnostics reads laboratory, procedure, surgery, and vaccination data from the clinic pricing workbook. These are external data feeds; they are not the same as Bark’s PostgreSQL records.

Workbook integrations require the running app’s Google configuration and an authorized account with access to the target spreadsheets. If a workbook is not connected, related screens may show an unavailable state or incomplete data rather than fabricated live values.

## Authentication, access, and audit

- Password login uses scrypt password hashes. Session tokens are random and opaque; only their hashes are stored in PostgreSQL.
- Session cookies are HttpOnly and SameSite. Production should use HTTPS so cookies can be Secure.
- Backend routes enforce permissions, account status, clearance, clinic scope, and resource ownership. Hiding a module or button in the client is not an authorization control.
- State-changing requests are checked against the configured trusted origin.
- Important administrative and operational changes write audit events. Audit history is designed to be append-only, with database protection against update and delete operations.
- Customer contact data should not be copied into issue reporting or logs unless required for the workflow; workbook exports mask phone sequences.

## Useful commands

```powershell
npm run dev                 # Vite development server
npm run dev:api             # API with watch/reload
npm run typecheck           # Client and server TypeScript checks
npm test                    # Vitest test suite
npm run build               # Typecheck and production frontend build
npm run preview             # Preview the Vite production build
npm run db:generate         # Generate a migration from schema changes
npm run db:migrate          # Apply committed migrations
npm run db:seed             # Seed access control and bootstrap admin data
npm run start:api           # Start the API process
npm run deploy:render       # Trigger the configured Render deploy hook
```

When changing the database, update `server/db/schema.ts`, generate and review the SQL migration, then apply migrations in the target environment before deploying code that depends on them. Keep production database credentials and administrative credentials outside the repository.

## Deploying to Render

The production API serves both `/api` and the Vite build from `dist`. Configure the Render service with a persistent PostgreSQL database and the required environment variables. The usual Node build command is `npm ci && npm run build`; the start command is `npm run start:api`. Apply database migrations as a deployment step before running code that requires a new schema. Set `APP_ORIGIN` to the deployed app origin and configure OAuth callback/authorized-origin settings to match.

The optional deploy hook only asks Render to deploy the latest commit for the service’s configured branch. It does not grant access to Render settings or logs:

1. Create a service deploy hook in Render.
2. Store its URL in the local `.env` as `RENDER_DEPLOY_HOOK_URL`.
3. Run `npm run deploy:render`.

## Deploying to Flarelax

Bark serves the Vite build from the Express API, so deploy it as one Node.js app. Use `npm run build` as the build command and `npm start` as the start command; `npm start` applies database migrations before starting the API. Set `NODE_ENV=production`, `DATABASE_URL`, `DATABASE_SSL=true`, `APP_ORIGIN` to the deployed app URL, and `TRUST_PROXY=true`. Add the existing integration settings from the current host as needed, keeping secret values in the Flarelax environment settings.

For a new empty database, run `npm run db:seed` once with a unique `GOD_EMAIL` and `GOD_PASSWORD` configured to create the initial administrator and built-in access data. Do not run the seed command on every application start. Update Google OAuth authorized origins and the Team Email callback URL (`{APP_ORIGIN}/api/team-emails/google/callback`) for the new app URL.

## Contributing and project notes

- Keep API authorization and input validation on the server, even when client-side validation exists.
- Add database changes as forward migrations; do not rewrite an already-applied production migration.
- Keep external integrations explicit about connection state and failure. A queued sync is not the same as a successful external delivery.
- Do not commit `.env`, OAuth tokens, app passwords, deployment hooks, database dumps, or private customer data.
- `BACKEND_PLAN.md` contains additional backend architecture and planning notes; check the implementation before treating older plan text as current behavior.

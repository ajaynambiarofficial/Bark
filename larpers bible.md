# Bark by Supertails: Larping Bible

This is a plain-language briefing for introducing Bark to colleagues, managers, and technical reviewers. Use it to explain what the product does, how its main parts fit together, and where it depends on connected services. It is a project guide, not a claim that every integration is always available.

## The one-sentence explanation

Bark is Supertails’ internal operations workspace for team workflows and clinic services, with role-aware access, operational records, dashboards, and connected Google Workspace data.

## The 30-second version

“Bark puts our team and clinic workflows in one web app. Staff can coordinate bookings and calendars, raise and track escalations, read notices, use clinic and pricing references, and access team dashboards. Administrators manage people, access, modules, goals, and catalog configuration. The browser talks to a TypeScript API, and PostgreSQL stores Bark’s operational records. A few live dashboards and workbook integrations use Google Sheets, so those views depend on the correct Google connection and sheet data.”

## The mental model

```text
Staff member or administrator
            |
            v
React web application (Vite build)
            |  HTTPS requests under /api
            v
Express + TypeScript API
            |  Drizzle ORM and transactions
            v
PostgreSQL

External connections: Google identity, Gmail API, and Google Sheets
```

- **The web app** shows pages and gathers input. It is not the final security boundary.
- **The API** checks identity, permissions, input, and business rules before returning data or making changes.
- **PostgreSQL** is the main store for Bark’s own user and operational records.
- **Google Sheets** is a connected data source and reporting destination for specific workflows. It is not a replacement for the application database.

Bark is a modular monolith: one application and API, organized into separate features. This keeps the system straightforward to deploy while the product continues to evolve.

## What Bark is for

Bark supports internal coordination across sales teams and clinics. It is not a public consumer shopping or appointment marketplace. The app combines team tools, Pawcare operations, clinic references, and administration in a single role-aware workspace.

## What people can do in Bark

### Team

- **Home:** review operational summaries, daily booking information, personal goals, and live agent productivity data when the source workbook is available.
- **Global search:** find sections and records the signed-in user is allowed to access.
- **Bookings and Calendar:** work with booking queues, clinic appointments, and shared schedule information.
- **Escalations:** report a clinic issue, route it to an owner, follow its status and service-level target, add comments, and review its activity.
- **Bug reports and feature requests:** submit issues through their own report modes and categories. Product areas such as Pawcare, Ameyo, Nugget, and Ticketing remain available in bug reporting while operational escalation routing uses Clinic Sales and Clinic Ops.
- **Issue analytics:** summarize escalations, bugs, and feature requests from the reporting workbook. When Google Sheets is disconnected, the page can show connection or sync status instead of live analytics.
- **Notice Board:** managers and other authorized staff can post notices with an expiry and importance; agents can view, comment on, and acknowledge notices.
- **Team Email:** authorized staff can draft messages and select employees or teams. Sending uses the connected shared Gmail account. Drafts can remain available even when sending is not configured.
- **Guide:** reference service and package details, clinic points of contact, locations, discounts, and a clinic finder.
- **Leaderboard and Agent Stats:** show month-to-date results and broader agent statistics for permitted roles. Productivity and show metrics come from the CX Clinic Dashboard workbook, so they depend on its data and column structure.

### Pawcare

- **Booking and Appointments:** support clinic-facing customer and appointment work, including customer/package context where available.
- **Quote generator:** create estimates from Bark’s service catalog and clinic pricing.
- **Clinic Chat:** coordinate clinic conversations.
- **Diagnostics:** search laboratory, diagnostic imaging, procedures, and vaccination reference data from the pricing workbook.
- **Pharmacy:** currently a placeholder; do not describe it as a complete pharmacy workflow.

### Administration

The Admin Control Center includes user management, roles and access, agent goals, bulk actions, escalation and issue oversight, configuration, module visibility, and audit history. Visibility settings can hide sections for the company or selected roles. They affect what people see and can open through the app; permissions are still independently enforced by the server.

## What stores data where?

| Information | Primary source | What to say |
| --- | --- | --- |
| Accounts, roles, access, sessions | PostgreSQL | The API checks access on protected requests. |
| Bookings, calendar events, escalations, comments, notices, email drafts, goals | PostgreSQL | These are Bark records, subject to each workflow’s permissions. |
| Service catalog and prices | PostgreSQL plus the pricing workbook | Supported catalog data syncs between the two. If both sides changed since the prior sync, the workbook value is applied. |
| Issue history and reporting | PostgreSQL plus the issue workbook | Bark queues issue updates and retries failed Sheets writes. The workbook supports reporting; it is not the session or booking database. |
| Daily productivity, monthly show results | CX Clinic Dashboard workbook | These dashboard views reflect external source data and may lag or be unavailable. |
| Diagnostics catalogue | Clinic pricing workbook | This is a reference feed, separate from appointment or medical-record storage. |
| Clinic map tiles | OpenStreetMap | The map needs a network connection to retrieve map tiles. |

Some pages may display a clear unavailable or stale state when a Google connection is missing, source data is malformed, or the provider is down. A connected account alone does not guarantee that a sheet has the expected headers or current information.

## Pricing sync: how to describe it

The API checks the configured pricing workbook approximately once per minute when Google OAuth and spreadsheet access are configured. Supported tabs include Grooming, Consultation, Vaccinations, Surgeries, Laboratory, Diagnostics, and Packages. Sheet edits can update Bark’s catalog, and catalog edits in Bark can update the matching workbook row. If a workbook row and its Bark record both changed since the last sync snapshot, the workbook wins for that pass. Package rows are not made bookable just because they are synchronized.

Use the quote generator as a pricing workflow, and use the Guide as a staff-facing reference. If a displayed rate looks wrong, compare the clinic/service row, its source workbook row, the current sync state, and any clinic-specific price override before quoting. Never assume two screens are in sync without checking their current source and timestamp.

## Escalations: a simple explanation

An escalation records an issue that needs clear ownership and follow-up. Depending on the selected form, it can include a title, description, category, clinic/service context, reporter, agent involved, priority, status, tier, target response time, comments, and activity history. The supported lifecycle includes new, assigned, in progress, awaiting response, resolved, closed, and reopened states, with transitions controlled by the workflow.

Clinic Sales and Clinic Ops are the current escalation routing choices. Bug reporting keeps additional product areas such as Ameyo and Nugget. The bug and feature request modes should be described separately from escalation routing even though analytics can report on all issue types together.

Issue updates can be queued for the shared Google workbook and retried after a Sheets failure. When configured, escalation email events are sent through Gmail. A successful database change, an email attempt, and a successful workbook write are different events; one does not prove the others succeeded.

## Security: what to say

Authentication asks, “Who signed in?” Authorization asks, “What can this person do?” Bark handles those separately.

- Passwords are stored as scrypt hashes; raw passwords are not stored in the database.
- Sessions use random opaque tokens. PostgreSQL stores a token digest, and the browser receives an HttpOnly, SameSite cookie.
- The API checks permission, clearance, account state, clinic scope, and resource access. Hiding a button in React is not sufficient protection.
- Mutating requests are restricted to trusted origins.
- Administrative and operational changes can generate audit events. Audit history is designed to be append-only and protected from update and delete operations in PostgreSQL.
- Tokens, app passwords, database passwords, OAuth secrets, and deploy-hook URLs belong in environment configuration, never in Git.

## A request lifecycle you can explain

For a booking or escalation change:

1. The browser sends a request to the Express API with the user’s session cookie.
2. The API identifies the session and checks the user’s permissions and scope.
3. The route validates the request and applies its workflow rules.
4. Drizzle performs the database operation, often in a transaction with an audit event.
5. The API returns the saved record or a structured error.
6. If the workflow also needs an external email or spreadsheet update, that integration runs separately and reports or retries its own result.

This separation is why “the page saved” should not automatically be translated into “the email was delivered” or “the sheet updated.” Check the integration status for those outcomes.

## Technology in plain English

| Technology | Role |
| --- | --- |
| TypeScript | Shared language and type checking for the UI and API. |
| React 19 | Builds the web interface from reusable components. |
| Vite 6 | Runs the local frontend server and builds production assets. |
| Express 5 | Hosts the REST API and, in production, the built app. |
| PostgreSQL 16 | Stores application data and enforces database constraints. |
| Drizzle ORM | Defines the typed database schema and runs queries. |
| Zod | Validates server configuration and API inputs. |
| Google APIs | Provide Google sign-in, Gmail sending, and spreadsheet access when configured. |
| Leaflet / OpenStreetMap | Display the clinic finder map. |
| Vitest | Runs the repository’s automated tests. |

## A good demo sequence

1. Sign in and show that the left navigation reflects the user’s role and enabled modules.
2. Open Home and explain which cards come from Bark’s API and which metrics come from the live CX workbook.
3. Open an escalation and show the owner, status, tier, comments, and activity history. Clarify that bug reports and feature requests use distinct report modes.
4. Show the Notice Board and explain expiry, comments, and acknowledgement.
5. Open the Guide or Quote Generator and explain where the catalog and prices come from.
6. Show Agent Stats or Leaderboard to explain the workbook-fed team metrics and their refresh/availability dependency.
7. If appropriate for the audience, show Admin Control Center and explain that server permissions remain the security boundary.

Avoid demoing a live send or a spreadsheet update without confirming the connected account and current integration status first.

## Questions people may ask

### “Is everything stored in Google Sheets?”

No. PostgreSQL stores Bark’s operational records. Google Sheets are used for selected external metrics, diagnostics reference data, pricing synchronization, and issue reporting.

### “If a notice or escalation is saved, did the email go out?”

Not necessarily. Saving the record and delivering email are separate steps. Email requires the shared Gmail account and the relevant event configuration to be working.

### “Can every employee see every module?”

No. Modules can be hidden by company or role settings, and API permissions and clinic scope are checked separately.

### “Are the metrics live?”

They reflect the connected workbook and its refresh cadence. The app can refresh its read periodically, but source-sheet updates, formulas, access, and data quality affect what appears.

### “Can we change pricing from either place?”

Supported catalog fields synchronize between Bark’s admin catalog and the pricing workbook. If both sides changed since the previous sync, the sheet’s version is applied. Check the source row and sync logs when investigating a mismatch.

### “Is the entire product finished?”

Bark includes multiple working team, Pawcare, admin, and integration workflows, but the product continues to evolve. Pharmacy is currently a placeholder, and external-data features depend on Google authorization and workbook quality. Describe capabilities by checking the current screen and source rather than promising that every module is complete.

## Local development quick reference

Requirements are Node.js 20+, npm, and Docker Desktop or PostgreSQL 16. From PowerShell:

```powershell
npm install
Copy-Item .env.example .env
# Set a unique GOD_PASSWORD in .env before seeding.
docker compose up -d postgres
npm run db:migrate
npm run db:seed
```

Run `npm run dev:api` and `npm run dev` in separate terminals, then open <http://localhost:5173>. Useful repository checks are `npm run typecheck`, `npm test`, and `npm run build`.

## Words to use precisely

- **Authentication:** verifying a user’s identity.
- **Authorization:** deciding whether that user may perform an action.
- **Module visibility:** deciding whether a section appears or can be opened; it does not grant API permission.
- **SLA:** a target time associated with responding to or handling an issue.
- **Outbox / queued sync:** a durable update awaiting external delivery; it is not proof of delivery.
- **Source of truth:** the system that owns a particular record or field. Bark and connected workbooks have different responsibilities.
- **Audit event:** a record of a significant action, separate from the operational record itself.

## Final summary

Bark is a role-aware operations app built on React, Express, TypeScript, and PostgreSQL. Its core workflows are supported by a real API and database, while selected reporting and reference experiences connect to Google Sheets. The accurate story is that Bark centralizes team operations and clinic workflows, with explicit boundaries between saved application data and external email or spreadsheet delivery.

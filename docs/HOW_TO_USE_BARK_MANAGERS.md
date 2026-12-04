# How to use Bark: Manager guide

This guide describes manager-facing workflows currently available in Bark. Your menu depends on your assigned role, permissions, and enabled modules; managers do not automatically have administrator access. Booking and Appointments are omitted because those screens are not live.

## 1. Sign in and orient yourself

1. Sign in with your company account.
2. Use the Team section for **Home**, **Agent Stats** (where permitted), **Escalations**, **Guide**, **Notice Board**, **Leaderboard**, **Calendar**, and **Team Email** (where permitted).
3. Use the Pawcare section for its tools only when they are enabled for your role. **Profile** is available for your own account details.
4. If you need a menu item or action that is missing, ask an administrator to review your role and module access. Do not share administrator credentials or use a colleague’s account.

## 2. Review team activity

### Home

Open **Home** for the team landing page and shortcuts. Some summary cards, targets, incentives, and call-quality examples are static/sample content. Use the pages that show their data source and reporting period for operational follow-up, and verify important figures before making staffing or performance decisions.

### Agent Stats and Leaderboard

1. Open **Agent Stats** to review the available agent activity and performance table. The page may expose a wide set of measures; scroll horizontally to see all columns.
2. Use the available filters and **Refresh** to reload the view.
3. Open **Leaderboard** for the ranked team view.
4. Check the displayed period, labels, and source before interpreting a value. Some data is spreadsheet-fed or illustrative rather than a complete, real-time source of record. Validate exceptions with the agent and the relevant source before taking action.

## 3. Coordinate using the Team Calendar

The calendar is for team events (meetings, offers, feedback sessions, and other events). It is not a clinic staffing, room, or booking-availability calendar.

1. Open **Calendar** and use the arrows to move between months.
2. Select a date to view its events.
3. If your role can manage events, choose **Add event** (or the equivalent create control), enter a title, event type, date, time, and description, then save.
4. Select an event to review it. Use **Edit** to correct details or **Delete/Cancel** to remove an event, confirming the prompt when asked.
5. Keep event titles specific and descriptions clear about attendees, preparation, and any required follow-up.

## 4. Publish and acknowledge team notices

1. Open **Notice Board** and review active notices before creating a new one.
2. If your role allows posting, create a notice with a clear title, audience, and concise action or deadline. Review it for sensitive information before publishing.
3. Open notices to read comments and acknowledgements. Respond in the post thread when the update relates to that notice.
4. Use acknowledgements to track that staff have read an instruction; an acknowledgement does not prove the requested work was completed.

## 5. Track and resolve escalations

1. Open **Escalations** to review the issue list and available filters.
2. Open an item to review its description, ownership, status, tier, comments, and activity history.
3. Add a concise update or internal comment with the latest facts, impact, owner, and next action.
4. When authorized, assign or transfer ownership, change status, raise the tier, resolve, or reopen the issue. Enter the reason requested by the interface so the decision is understandable to the next person.
5. Use **New Escalation**, **Report Bug**, or **Feature Request** to record a new operational issue, software defect, or product idea respectively. Avoid duplicate entries; search first.
6. Attachments are preview-only and are not actually uploaded in the current UI.

**Current-state limitation:** The operational Escalations screens currently use browser-local preview data. They do not provide a dependable shared, persistent queue across users/devices, even though a separate server-side escalation API exists. Do not use the preview as the sole record, audit trail, or notification mechanism. Follow the established operational channel for urgent issues and confirm ownership directly.

## 6. Team Email (where permitted)

1. Open **Team Email** and select **New draft**.
2. Enter a clear subject and message. Search the recipient list or use **All active employees** or **Sales team** for a group selection.
3. Review every recipient and the preview. Use the selection count to catch an unintended broad distribution.
4. Choose **Save draft** to retain a draft, or **Send email** to send once the shared mailbox is configured and the content is approved.
5. Reopen items from **Your messages** to continue drafts or review sent history. Drafts are not delivered until sent.
6. Shared mailbox connection controls are available only to administrators. If sending is unavailable, ask the Bark administrator to configure the shared Gmail connection; do not attempt to bypass the control.

## 7. Pawcare reference and tools (where enabled)

### Guide

Use **Guide** to review service references, packages, clinic points of contact, clinic locations, and the clinic map. The Discounts section may be empty. It is a static reference and does not centrally validate current price, clinic availability, or discount eligibility. Confirm details with the clinic and approved commercial guidance before quoting them.

### Quote generator

1. Open **Pawcare → Quote generator** and select the clinic.
2. Enter customer name and phone, search the clinic service catalog, and add the requested services.
3. Review quantities and unit prices. Prices can be edited in the quote builder, so verify any change against approved terms.
4. Apply only a discount authorized for that customer and clinic. Enter its code/reference where requested; Bark does not validate discount codes or enforce an approval workflow.
5. Generate and review the quote, then use **Print / Save PDF** to produce a copy.
6. Quotes are ephemeral and are not persisted as records. The WhatsApp brochure action is not connected and does not send a message.

### Diagnostics

Use **Pawcare → Diagnostics** to read the available categories and values from an external pricing workbook. It is read-only and does not guarantee current price or availability. Confirm with the clinic before committing to the information.

### Clinic Chat and Pharmacy

- **Clinic Chat** contains seeded sample conversations. Messages stay in the browser page session and are neither delivered nor persisted. Attachments are preview-only. Use an approved team channel for real messages.
- **Pharmacy** is a placeholder and does not support operational pharmacy workflows yet.

## 8. Admin account: what administrators can manage

Admin Control is restricted to the **god** and **system administrator** roles. A manager can use these controls only if their account has one of those roles. The controls below describe the current Admin Control screen; available actions can also depend on permissions and the connected backend. In demo/mock mode, some controls display sample data and cannot save to the real system.

### Users

1. Open **Admin Control > Users** and search for the employee by name, email, employee ID, or role.
2. Choose **Create account** to add a user. Enter their employee ID, name, work email, initial password, role, department, team/assignment, and clinic access.
3. Choose **Edit** to update an existing user's employee ID, name, email, phone/profile notes, role, clearance level, department, team/assignment, account status, or clinic access. Enter a reason for the change.
4. Use **Change password** to set a new password and provide a reason. This signs the user's active sessions out. The password is not shown again.
5. Use **Suspend** or **Reactivate** to change account access, and provide the requested reason. Review the target account carefully before saving.
6. Accounts at or above your own clearance are protected from editing. A system administrator cannot edit a higher-clearance administrator; only the god role can manage those accounts.

### Agent goals

1. Open **Agent goals** and choose an active agent.
2. Select a daily, weekly, or monthly booking target (which updates the corresponding Home tracker), or choose a custom goal.
3. Enter the target, unit, start/end dates, and optional notes. Add a reason and save.
4. Edit, archive, or restore a goal when plans change. The reason is recorded. Goal assignment needs the connected backend and does not save in mock-auth mode.

### Bulk Actions

1. Open **Bulk Actions** and choose **Agent accounts** or **Services**.
2. Download the matching CSV template, prepare the file using its expected columns, then upload it.
3. Review the preview and validation errors before creating anything. Invalid rows are skipped; correct the source file and re-upload if needed.
4. For agent imports, export the generated initial passwords immediately. They are shown only for that page session; share them through an approved secure method.
5. Service imports apply the imported services to selected clinics using the base price and duration. Review clinic selection and row values before creation.
6. Bulk actions require the live backend and are disabled in mock-auth mode.

### Escalations & issues

The Admin Control **Escalations & issues** panel provides administrative review and deletion controls for escalation records. Use it only for an approved cleanup or support task, confirm the record first, and keep the reason/context in the approved operational process. The everyday escalation preview is browser-local and is not a dependable shared queue, so this panel should not be treated as proof that staff escalations are persisted or delivered.

### Configure: business setup

Open **Configure** and select the relevant tab. Configuration changes ask for a reason and are added to the admin audit history.

- **Appearance:** turn the seasonal snowfall effect on or off on the login page. This changes presentation only, not sign-in or security.
- **Clinics:** edit an existing clinic's name, address, timezone, phone, email, and active status. Confirm details with the clinic owner before changing them.
- **Services:** manage service catalog entries, including service code/name/category, default duration and price, whether a service is available for Pawcare booking, and clinic-specific availability, price, and duration overrides. These controls do not make the Booking and Appointments screens live.
- **Offers:** create or edit an offer code/name, percentage or fixed discount, minimum quote subtotal, applicable clinic (or all active clinics), start/end date, description, and active status. Offers in their valid date window appear in the quote generator for a matching clinic. The quote flow is still ephemeral and does not create a persistent quote record.

### Modules

1. Open **Modules** and optionally choose a role to inspect its section visibility.
2. Toggle a section to show or hide it for all staff by default, or set a role-specific override.
3. Hidden sections disappear from navigation and direct links redirect to an available section. Visibility only controls whether the section is shown; it does not grant the user permission to perform its actions.
4. Use a reasoned, approved change and verify the affected role afterward. Do not hide a module as a substitute for suspending an account or removing its permissions.

### Audit Center

Open **Audit Center** to review recorded administrative events, including the action, record, time, and reason where present. Use it to check whether an administrative change was recorded. The screen is a limited recent-events view, not a full search/export/retention investigation tool.

### Admin API settings not exposed as normal Admin Control workflows

The server also has endpoints for roles and permissions, clinics, workflow/SLA policies, assignment rules, general settings, feature flags, sessions, and other administration. The current Admin Control UI does not expose all of these as configuration forms. Do not assume that an API capability is available in the interface; route those requests to the designated system administrator and follow the approved change process. Never edit the database directly as a workaround.

## 9. Data handling and operational cautions

- Verify customer and pet details, clinic, service, prices, discount authority, and reporting period before acting.
- Treat Preview/sample data, static guide content, and page-session data as non-authoritative.
- Bark currently has incomplete notification delivery and several workflows are not connected to shared persistence. Confirm high-impact changes with the affected owner through the established channel.
- Share only information needed for the task, especially where customer health or contact details are involved.
- Sign out or lock the workstation when finished on a shared device.

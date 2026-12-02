# CUAgain

**Lost Something? Find It Again.**
A web-based lost-and-found platform for Capitol University students.

Current build: **Phase 3 (Database and user management)**, on top of Phase 2 (landing page and authentication) and Phase 1 (foundation and design system).

## Run it

```bash
npm install
cp .env.example .env.local      # then fill it in, see "Connect Supabase" below
npm run dev
```

Open the address shown in the terminal (usually http://localhost:5173). The landing page works without any setup. The account pages show a yellow notice until Supabase is connected.

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm run build` | Type-check and create the production build |
| `npm run preview` | Preview the production build |
| `npm run lint` | Check the code for problems |
| `npm run test:db` | Build a scratch local Postgres database and run the access-control tests (needs PostgreSQL installed) |

## Connect Supabase (one-time, about 10 minutes)

1. Create a project at supabase.com. In **Project Settings, API**, copy the project URL and the **publishable** (anon) key into `.env.local`:
   ```
   VITE_SUPABASE_URL=https://xxxx.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
   ```
   Never use the service-role key here. Restart `npm run dev` after editing `.env.local`.
2. **Authentication, URL Configuration**
   - Site URL: `http://localhost:5173`
   - Redirect URLs: add `http://localhost:5173/login` and `http://localhost:5173/reset-password`
   - When you deploy, add the same two paths on your real domain.
3. **Authentication, Sign In / Providers, Email**
   - Turn **Confirm email** on. Users cannot sign in until they verify.
   - Set the password rules to match the app: minimum length 8, and require lowercase, uppercase and digits.
4. **Email sending.** Supabase's built-in email is fine for testing but heavily rate-limited. For real use, add Brevo's SMTP details under **Authentication, SMTP Settings**, as the roadmap plans.

The school email domain is a separate setting, see "Email domain" below.

## What works in Phase 2

| Route | Page |
| --- | --- |
| `/` | Landing page: hero, purpose and benefits, how it works, report guidelines, claiming, FAQs |
| `/register` | Create an account (username, student ID, school email, user type, password, terms) |
| `/verify-email` | "Check your email" with a resend button (60 second cooldown) |
| `/login` | Sign in, with resend for unverified accounts |
| `/forgot-password` | Request a reset link |
| `/reset-password` | Choose a new password from the emailed link |
| `/portal` | Signed-in placeholder (signed-out visitors are sent to `/login` and brought back after) |
| `/design-system` | Living documentation of every token and component, plus roadmap progress |

The public navbar's **Student Web Portal** button goes to `/login` when signed out and to `/portal` when signed in.

## Registration rules (from the roadmap)

| Field | Rule |
| --- | --- |
| Username | 3 to 20 characters: letters, numbers, dots, underscores |
| Student ID | Exactly 7 digits |
| School email | Valid email, and the part before the `@` must equal the student ID |
| User type | Student, Staff or Teacher |
| Password | 8 to 72 characters with a lowercase letter, an uppercase letter and a number |
| Terms | Must be accepted |

All rules live in `src/utils/authSchemas.ts`. Browser checks are for usability only. Supabase Auth enforces the real security.

### Email domain

The roadmap says to **confirm the exact approved domain with the university before enforcing it**. So the domain is a setting, not hard-coded. Once confirmed, set it in `.env.local`:

```
VITE_SCHOOL_EMAIL_DOMAIN=g.cu.edu.ph
```

Until then, registration still checks that the email prefix matches the student ID, but accepts any domain. Since Phase 3 the database enforces the domain too, see "Email domain, server side" below.

## Security notes

- The browser only ever uses the publishable key. `.env.local` is git-ignored.
- A user's role is **never** taken from sign-up data. Roles are assigned only by the database, so nobody can make themselves an admin.
- Registering an email that already exists looks the same as a new registration, and password reset always says "if an account exists", so the forms never reveal who has an account.
- Raw server errors are never shown. Each one is mapped to a short, safe message.
- The email address on the "check your email" page is passed in router state, not in the URL.
- `ProtectedRoute` only controls what the screen shows. Real protection comes from Row Level Security (Phase 3, below).
- The terms of use in `src/pages/auth/TermsDialog.tsx` are a **draft**. Have the school approve the final wording before real users sign up.

## Design rules

- No emojis. Use Lucide icons.
- The logo is the red location pin with a parcel and magnifier. It is an SVG (`public/logo/cuagain-logo.svg`, mark only in `cuagain-mark.svg`), so it stays sharp at any size. The `Logo` component shows it with the CUAgain wordmark.
- Capitol red is used sparingly. White and soft grey carry most of the interface.
- Tokens live in `src/styles/tokens.css`. Components read those variables and never hard-code colours or sizes.
- Fonts: **Fraunces** (headings) and **Manrope** (interface), loaded from Google Fonts in `index.html`.

## Project structure

```
src/
  components/
    common/       Button, ButtonLink, PortalButton, Badge, FormNotice, Dialog, PageLoader, Logo ...
    forms/        TextField, TextAreaField, SelectField, CheckboxField, PasswordRequirements
    auth/         AuthShell, ProtectedRoute, NotConfiguredNotice, shared form styles
    cards/        ItemCard
    navigation/   AppLayout (public site), Navbar, Footer, ScrollToHash
    shell/        AppShell, PortalShell (students and staff), AdminShell, PageHeading, SubmissionsTabs
  config/         env.ts (public settings read from .env.local)
  context/        AuthProvider (keeps the session and the user's profile and role in sync)
  services/       supabaseClient, authService (sign-in, sign-up, reset), profileService (profile and avatars)
  pages/
    landing/      HomePage and its sections
    auth/         Login, Register, VerifyEmail, ForgotPassword, ResetPassword, TermsDialog
    portal/       PortalPage (placeholder, shows the profile and role from the database)
    design-system/
  hooks/          useAuth, useCooldown, useAuthLinkError, useCssVariableValue
  utils/          authSchemas, routes, redirect, categories, formatDate ...
supabase/
  migrations/     SQL migrations 1 to 7 (Phase 3)
  tests/          harness.sql, rls_tests.sql, run.sh (access-control tests)
  functions/      Edge Functions (Phase 6)
```

## Phase 2 completion check

| Roadmap check | Status |
| --- | --- |
| Landing page sections and responsive layout | Done, checked at desktop and phone width |
| Registration, validation, terms | Done |
| Email verification and resend | Done in the app. Needs your Supabase project to send real emails |
| Login, logout, protected pages | Done |
| Forgot and reset password | Done in the app. Needs your Supabase project to send real emails |
| Works with real Supabase accounts | **Not yet verified.** See below |

I tested every flow in a real browser against a simulated Supabase API: validation messages, the exact data sent on sign-up, redirects, session restore on reload, resend, reset and sign-out. I could not test against a live Supabase project from here. After you connect yours, try the full loop once: register, open the verification email, sign in, sign out, reset the password.

## Phase 3: database and user management

Everything lives in `supabase/migrations`, in order. Nothing in the app needs to change when you apply them.

### Apply the migrations (about 5 minutes)

Easiest way, no tools needed:

1. Open your Supabase project, then **SQL Editor, New query**.
2. Open each file in `supabase/migrations`, in number order (`...000001` first, `...000007` last). Paste it in and click **Run**. Wait for "Success" before the next one.
3. Open **Table Editor**. You should see 28 tables, and each one shows "RLS enabled".

If you use the Supabase CLI instead: `supabase link`, then `supabase db push`.

Run them on a fresh project. They create everything from scratch and are not meant to be run twice.

### Make the first super admin (once)

There is deliberately no button or sign-up trick that creates an administrator. Do it by hand:

1. Register normally in the app and verify your email.
2. In the SQL Editor run (use your own 7-digit student ID):
   ```sql
   update public.profile_private set role = 'super_admin' where student_id = '1234567';
   ```
3. Sign out and in again. The portal now shows "Super administrator".

From then on a super admin promotes other people with the `set_user_role` function (the Phase 7 admin dashboard will have a screen for it).

### Set the school email domain (when the university confirms it)

```sql
update public.app_settings set value = 'g.cu.edu.ph' where key = 'allowed_email_domain';
```

While the value is empty any domain is accepted (the email must still start with the student ID). Also set `VITE_SCHOOL_EMAIL_DOMAIN` in `.env.local` so the form warns people before they submit.

### What the database stores

| Table | Holds | Who can see it |
| --- | --- | --- |
| `profiles` | Username, user type, avatar | Every signed-in user |
| `profile_private` | Student ID, email, role, account status | Only the owner and administrators |
| `avatars` | The avatar choices | Everyone signed in |
| `categories` | The 7 item categories | Everyone signed in |
| `reports` | Lost and found reports | Everyone, except hidden ones (owner and admins only) |
| `item_images` | Photo records (files go in Storage in Phase 4) | Public photos to everyone. ID photos only to the owner and admins |
| `claims` | Ownership claims | The claimant and administrators only |
| `claim_evidence` | Proof files for a claim | The claimant and administrators only |
| `message_requests`, `conversations`, `conversation_members`, `messages` | Private chat | The two people in the chat only. Not even administrators |
| `community_messages` | Community chat | Everyone signed in (admins can remove posts) |
| `notifications` | Alerts | Each user sees their own |
| `activity_logs`, `error_logs` | Audit trail and errors | Administrators read only. Nobody can edit or delete from the app |
| `watchlist` | Categories a user follows | Each user sees their own |
| `feedback` | Rating after a completed claim | The author and administrators |
| `app_settings` | Rules such as the email domain | Super admins only |

### How it stays secure, in plain English

- **Every table has Row Level Security.** With no rule, nobody can read or write a row. Each rule says who gets in.
- **Supabase opens new tables to everyone by default**, so every table first has all access removed and then gets back only what the app needs. Signed-out visitors can touch nothing.
- **Public and private data are in separate tables.** Row Level Security works on whole rows, so student IDs and emails live in `profile_private`, which other users cannot read at all.
- **Dangerous fields have no write access.** From the browser a user can change only their username and avatar. They cannot change their role, status, student ID, a report's status, or a claim's decision. Those happen only through database functions that first check who is calling.
- **The role comes from the user type they pick at registration, never from sign-up data.** A hacked sign-up request that includes `"role": "super_admin"` is ignored (this is tested).
- **Registration rules are enforced by the database**, not only the browser: username format, 7-digit student ID, email starts with the student ID, user type, no duplicates (usernames ignore upper/lower case), and the school domain once set. A sign-up that breaks a rule is refused as a whole.
- **Suspended accounts** can still sign in and read, but cannot post, report, claim, message or edit. (Cutting off sign-in completely needs a server function, planned for Phase 7.)
- **The last super admin cannot be removed**, so you cannot lock yourself out.
- **Role changes, suspensions and moderation are written to `activity_logs`** by the database itself, so they cannot be skipped or forged.
- **Claim rules:** only found items, not your own, not hidden, not already completed, one live claim per person per item, and only you and administrators see it. The person who found the item cannot see who claimed it or the evidence, so nobody can copy a claimant's proof.
- **Photos of IDs are always private**, even if the upload asks for public.

### Test it

`npm run test:db` builds a scratch database, applies all migrations and runs **210 checks**. Each one pretends to be a real user (signed out, student, staff, administrator, super admin, suspended) and tries both allowed actions and attacks: reading someone else's claim, promoting yourself to admin, forging a log entry, posting while suspended, and so on. Every attack must be refused. The script needs PostgreSQL 15 or newer on your computer. It never touches your Supabase project.

### Phase 3 completion check

| Roadmap check | Status |
| --- | --- |
| Profiles, roles and permission tables exist | Done (migrations 1 to 7) |
| Table access rules work as intended | Done, 210 automated checks pass on a local Postgres that imitates Supabase |
| Unauthorized queries are refused | Done, covered by the same checks |
| App reads the profile and role from the database | Done (`profileService`, `AuthProvider`, portal) |
| Works on your real Supabase project | **Not yet verified.** Apply the migrations, then register, check the portal shows your username and role, and try the super admin step above |

What is intentionally left for later phases: file storage rules (Phase 4, with the upload screens), the claim review actions approve, reject and complete (Phase 5), chat live updates (Phase 6), the admin screens and full sign-in blocking for suspended users (Phase 7).

## Phase 4: reports, photos, search and dashboard

Routes (all need sign-in):

| Route | What it is |
| --- | --- |
| `/portal` | Overview: welcome card, your numbers, newest reports, claims and notices (student portal shell) |
| `/reports` | Browse and search every report |
| `/my-reports` | Your own reports |
| `/reports/new/lost`, `/reports/new/found` | Report forms |
| `/reports/:id` | Report detail (owners can edit or delete while the report is open) |
| `/reports/:id/edit` | Edit form |

How it works:

- **Search and filters** run in the database through the `search_reports` function (migration 8): type, category, location, date range, status, sort and paging. Filters live in the page address, so a search can be shared and the Back button behaves.
- **Photos** are prepared in the browser first: re-encoded as JPEG (this removes location data from the picture), at most 1600 px wide, 5 MB, 5 per report. The storage bucket `item-images` is private; pictures are shown with short-lived signed links. Photos of IDs and cards (restricted categories) are never visible to other users.
- **Reports can be changed only while open.** Once someone reviews a claim they are locked, enforced by the database and not only the screen.

Migration 8 (`storage_and_search`) is applied to your Supabase project (`lost and found systen`). Run `npm run test:db` to re-check the access rules (250 checks).

### Phase 4 completion check

| Item | Status |
| --- | --- |
| Report lost and found items with photos | Done |
| Browse, search, filter, sort, page | Done |
| Edit and delete own open reports | Done |
| Dashboard with live data | Done |
| Automated checks | 130 browser checks (Phase 4), 76 (Phase 2 and 3), 250 database checks, all passing against a simulated Supabase |
| Works end to end on your real project | **Not yet verified.** Create a report with a photo and confirm it appears in Browse |

Left for later: claiming an item (Phase 5), admin report controls (Phase 7), search by photo (Phase 8, the button is already there but disabled), and cleanup of orphaned photo files.

## Phase 5: claims and item recovery

How a claim moves:

```
Pending -> Under review -> Approved -> Completed          (item handed over)
Pending / Under review -> More information required -> Pending (claimant answers)
Pending / Under review / More information / Approved -> Rejected   (administrator)
Pending / Under review / More information / Approved -> Cancelled  (claimant withdraws)
```

Routes (all need sign-in):

| Route | Who | What it is |
| --- | --- | --- |
| `/reports/:id/claim` | Any member except the finder | Send a claim: explanation plus up to 5 proof files |
| `/claims` | Claimant | Your claims |
| `/claims/:id` | Claimant | Status, the administrator's note, progress timeline, proof, cancel, answer questions |
| `/admin/claims` | Administrators | Review queue (oldest first) with filters |
| `/admin/claims/:id` | Administrators | Claimant details, proof, review tools, handover |

Rules enforced by the database (migration 9), not only the screens:

- Only administrators review claims, and never their own. Approval and handover are separate steps, so an item is only marked returned after an administrator confirms it was physically handed over.
- Approving needs a written note (where and when to collect). Rejecting and asking for more information need a note too.
- Only one claim per item can be approved. When a handover is confirmed, the report closes and every other open claim on it is rejected automatically.
- A new claim does not lock the finder's report. It locks only when an administrator starts a review, so nobody can freeze someone's report by sending claims.
- A finder cannot delete a report that has live claims.
- Every status change is written to the claim history (who, when, from, to, note) and the activity log, and people are notified: claimants about each decision, administrators about new claims and answers, the finder when the item is returned.
- Proof files live in the private `claim-evidence` bucket (JPG, PNG, WebP, PDF; 10 MB). Only the claimant and administrators can open them. Once attached, a file cannot be deleted from the app.
- Hardening added in the same migration: a photo or evidence record can only point at a file inside its own owner and item folder. Without this, a crafted record could have been used to read someone else's file.

Migration 9 (`claims_workflow`) is applied to your Supabase project. `npm run test:db` now runs 317 checks.

### Phase 5 completion check

| Item | Status |
| --- | --- |
| Send a claim with an explanation and proof | Done |
| Claim list and detail with progress timeline | Done |
| Administrator queue, review, approve, reject, ask for more information | Done |
| Handover confirmation closes the report | Done |
| Cancel a claim, answer a request for information | Done |
| Notifications link to the claim | Done |
| Automated checks | 90 browser checks (Phase 5), 130 (Phase 4), 76 (Phase 2 and 3), 317 database checks, all passing against a simulated Supabase |
| Works end to end on your real project | **Not yet verified.** See the checklist below |

Try on your real project (you need two accounts, one made administrator):

1. Account A reports a found item. Account B sends a claim with one photo and one PDF.
2. As the administrator, open Review claims, start the review, ask for more information, answer as B, approve with a note, then confirm the handover.
3. Check B was notified at each step and the item shows as returned.

Left for later: feedback after a completed claim (the table exists), email notifications (Phase 6 with Brevo), the full administrator dashboard (Phase 7), search by photo (Phase 8), and cleanup of orphaned files.

## Phase 6: communication and notifications

Routes (all need sign-in):

| Route | Who | What it is |
| --- | --- | --- |
| `/notifications` | Everyone | Alerts inbox: open, mark read, mark all read, delete, plus email settings |
| `/messages` | Everyone | Conversations and message requests (`?tab=requests`) |
| `/messages/:id` | The two people in it | Private chat with block and report |
| `/community` | Everyone | Shared chat; report a message; administrators can remove one |
| `/admin/abuse` | Administrators | Reported messages and people, with a saved copy of the reported text |

The navigation shows a bell with the number of unread alerts, a badge on Messages, and a dot on Community when someone else posted since you last looked.

How private messaging works: on an item page, "Message <name>" sends a short request. Nothing reaches the other person's conversations until they accept. Either person can block the other from the chat page; blocking stops messages and new requests in both directions, and blocked people's messages are hidden in the community chat for you.

Rules enforced by the database (migrations 10 and 11), not only the screens:

- Only the two people in a conversation can read it. Administrators cannot.
- No message or request is allowed between blocked people, to inactive accounts, or when a conversation already exists. At most 10 requests can be waiting at once.
- Speed limits: 30 private messages and 8 community messages per minute per person.
- A report keeps a copy of the message as it was when reported, so editing or deleting it later does not erase the evidence. One report per person per target. Administrators are notified.
- Removing a community message is administrator-only and recorded in the activity log.

Notifications and email:

1. Every alert is saved in the app first. Whatever happens to email, the alert is there.
2. If the person's settings allow, an email is queued in `email_outbox`. Report and claim updates are on by default; message emails are off by default.
3. The Edge Function `process-email-outbox` sends queued emails through Brevo (key kept as a server secret) and records success or the error. It retries up to 5 times. Emails never contain private message text.
4. The function can only reach the queue through one narrow database function; it cannot read profiles or notifications directly.

Setup steps for Brevo, the function, the webhook, retries and registration emails are in `docs/PHASE6_EMAIL_SETUP.md`.

Migrations 10 (`communication`) and 11 (`email_worker`) are applied to your Supabase project. `npm run test:db` now runs 396 checks. Template tests: `node --experimental-strip-types supabase/functions/process-email-outbox/template.test.ts`.

### Phase 6 completion check

| Item | Status |
| --- | --- |
| Community chat with names, times, report, admin removal | Done |
| Private message requests: send, accept, decline, unread counts | Done |
| Block, unblock, report a message or a person | Done |
| Notifications inbox, bell with count, email preferences | Done |
| Email through Brevo with in-app record and retry | Code written; **not deployed or tested with real email** |
| Realtime updates | Built with a 6 to 30 second polling fallback; **not tested against the real project** |
| Automated checks | 64 browser checks (Phase 6), 90, 130, 76 (earlier phases), 443 database checks, all passing against a simulated Supabase |
| Works end to end on your real project | **Not yet verified.** See the checklist below |

Try on your real project (two accounts):

1. Account A opens a found item posted by B and sends a message request. B sees it in Messages, Requests, and accepts.
2. Chat both ways. Check the badge and bell update, and the unread count clears when the chat is opened.
3. Block, then confirm sending is refused. Unblock. Report a message and, as administrator, open Abuse reports.
4. Post in Community from both accounts; as administrator remove a message.
5. After the Brevo steps: submit a report and check the email arrives.

Left for later: search by photo (Phase 8), typing indicators and read receipts.

## Phase 7: administration, monitoring and responsive layout

Administrators get an **Admin** area (one link in the top bar, then tabs: Overview, Users, Reports, Claims, Abuse, Activity, Errors, Analytics). Students who open an admin address see a calm "This area is for administrators" page, and the database refuses them as well.

| Screen | What it does |
| --- | --- |
| Overview | Counts: registered users, reports (lost and found), recovered items, pending claims, found this month, found items unclaimed over 5 days. A "Needs attention" list links to claims, unclaimed items, unresolved errors and failed emails |
| Users | Search, filter by type and status, suspend or restore, change roles (super admin only). You cannot change your own account |
| Reports | Search, filter, hide or unhide with a note, mark a duplicate (paste the original's address), correct a status. The Overview "unclaimed" tile opens this list pre-filtered |
| Activity | Who did what, filterable by category, paged |
| Errors | Unexpected faults only (server 5xx, page crashes, uncaught errors, final email failures), de-duplicated with a count, with Open / Investigating / Resolved / Ignored |
| Analytics | Weekly lost, found and recovered chart, reports per category, claims by status, average recovery time |

Definitions used: pending claims are pending, under review or more-info-required; "this month" uses the Asia/Manila calendar month; unclaimed means a visible, open found report older than 5 days (by report date) with no live claim; recovery time is the time from the found report being posted to the claim being completed.

**Error monitoring.** Expected problems (wrong password, validation) are never logged. Messages are sanitised (no emails, ids or file names), repeated problems are counted instead of repeated, and a flood is capped. The error log is readable by administrators only.

**Responsive layout.** Every screen was checked at 320, 390, 768, 1024 and 1366 px wide for sideways scrolling. Fixes: report lists and filters, design-system page, analytics, show-password button (40 px), auth links (bigger touch area on phones). The admin tabs scroll sideways on narrow screens by design.

Database migrations 10, 11 and 12 are new (email worker and admin monitoring functions).

### Phase 7 completion check

| Item | Status |
| --- | --- |
| Admin overview, users, reports, activity, errors, analytics | Done |
| Error capture (client and server) | Done |
| Phone, tablet and desktop layout of every screen | Done, checked in a real browser engine at 5 widths |
| Automated checks | 65 admin browser checks, 160 layout checks, 90, 130, 76, 64 (earlier phases), 443 database checks, all passing against a simulated Supabase |
| Works end to end on your real project | **Not yet verified.** Migration 12 is applied to the live project, but no one has signed in and used these screens there |

Try on your real project: sign in as an administrator, open Admin, check the numbers against Supabase, suspend and restore a test user, hide and unhide a test report, and open Errors (it should be empty or show only real faults).

Left for later: search by photo (Phase 8).

## Phase 8, part 1: campus places and QR handover

**Campus places.** Reports now use a controlled list of campus places (Library, Cafeteria, Gymnasium and so on) plus an optional exact spot, or "Somewhere else" with a description. The place is stored both as a code (for reliable filtering later) and as a readable line, so the existing location search still works. The starter list in migration 13 is generic: replace the rows in the `campus_locations` table with the real Capitol University building names.

**QR handover.** When a claim is approved, the owner sees a QR code on the claim page. Staff open **Admin, Handover** (or scan the QR with a phone camera, which opens the same page), check the person's school ID against the name shown, and press Confirm. The QR holds only a link with a random 64-character code: no names, student numbers or emails. The code works once, only for an approved claim, cannot be confirmed by the claimant, and cannot be confirmed by an administrator on their own claim. Staff lookups and confirmations are written to the activity log. The QR picture is drawn in the browser, so the code is never sent to another site.

| Item | Status |
| --- | --- |
| Campus place picker, exact spot, edit prefill | Done |
| QR on approved claim, staff lookup and confirm, one-time use | Done |
| Automated checks | 26 new browser checks, 170 layout checks, 130, 90, 76, 65, 64 earlier, plus database checks for the new rules, all passing against a simulated Supabase |
| Works on your real project | **Not yet verified.** Migration 13 is applied; nobody has used these screens there. Scanning with a real phone camera is untested |

Try on your real project: file a report with a campus place; as a second account claim it; as admin approve; open the claim as the owner, scan the QR with a phone, sign in as another admin, confirm.

Photo matching is covered in part 3 below.

## Phase 8, part 2: saved reports and feedback

**Saved reports.** On any report that is not yours, **Save this report** adds it to your **Saved items** (open My submissions, then Saved items). When a saved report changes status (for example it becomes claimed or is returned), you get an in-app notice that links to it. These notices are not emailed. You cannot save a hidden report, and a suspended account gets no notices.

**Feedback.** After a handover is complete, the owner sees a "How did it go?" card on the claim: a 1 to 5 star rating, an optional issue type and an optional comment, once per claim. Only administrators can read it. **Admin, Feedback** shows the number of responses, the average rating, the ratings spread and a "Recurring issues" chart, with a filter for low ratings (1 to 2) and a link to each claim.

| Item | Status |
| --- | --- |
| Save and unsave, Saved items page, status notices | Done |
| Feedback form, admin summary and list | Done |
| Automated checks | 22 new browser checks, 185 layout checks, 130, 90, 76, 65, 64, 26 earlier, 485 database checks, all passing against a simulated Supabase |
| Works on your real project | **Not yet verified, and migration 14 must be applied first.** Run `supabase/migrations/20261129000014_watchlist_and_feedback.sql` in the Supabase SQL editor (it replaces one policy, adds a trigger, a column and a function) |

Not done by design: watching a whole category (the table supports it, the screen does not). Photo matching is covered in part 3 below.

## Phase 8, part 3: photo and text matching

**Possible matches.** On your own open report, a **Possible matches** panel lists open reports of the other type that look similar, labelled "Similar" or "Very similar", with a **Refresh matches** button. Weak guesses are hidden. **Search by photo** on Browse compares a photo from your device with open reports; the photo is not saved. Reports are prepared for matching automatically when saved.

It runs on Cloudflare Workers AI (`@cf/google/embeddinggemma-2`, free daily allowance) through a small Worker in `cloudflare/embedder` that holds no Supabase secrets. Photos of restricted categories (such as IDs) are never sent: only their words are. Daily per-person and site-wide limits are stored in `app_settings`. Setup, accuracy measuring (`scripts/eval-matching.mjs`) and the scaling notes are in `docs/PHASE8_MATCHING_SETUP.md`.

| Item | Status |
| --- | --- |
| Migration 15 (vectors, limits, ranking functions), Worker, panel, photo search | Done |
| Automated checks | 22 new browser checks (simulated Worker and database), 15 Worker tests, 513 database checks, earlier browser suites, all passing |
| Works on your real project | **Not verified.** Migrations 14 and 15 must be applied, the Worker deployed, and `VITE_EMBEDDER_URL` set. The Worker has never run against the real model, so accuracy is unmeasured and the two cut-offs in `src/utils/matching.ts` are placeholders until you run `scripts/eval-matching.mjs` on real photos |


## Phase 9, part 1: live security and performance check

Read-only check of the real Supabase project with its built-in advisors (nothing was changed there).

| Finding | Verdict |
| --- | --- |
| Tables `embedding_usage`, `item_embeddings`, `handover_codes` have RLS and no policy | Intentional: nobody can read them directly, only the checked functions can |
| Anonymous users can run `log_client_error` | Intentional and limited: the function cleans the text, hides emails and tokens, and drops entries above 30 a minute or 300 an hour |
| 32 functions callable by signed-in users | Expected: every one checks who is calling inside, and the 513 database checks test this |
| Leaked password protection is off | **Needs you:** Supabase dashboard, Authentication, Password security. It may need a paid Supabase plan; if it does, the password rules in the app still apply |
| 16 foreign keys without an index | Fixed in migration 16 (`20261130000016_fk_indexes.sql`). Run it in the SQL editor; it is safe to run twice |
| 23 unused indexes | Ignore for now: the project has no traffic yet. Check again after real use |

The live project has no reports yet and one profile, so no real flow has been exercised there. Phase 9 still needs the account-by-account tests from the roadmap on the real project.

## Phase 9, part 2: stranger sweep

A new section in the database tests (`supabase/tests/rls_tests.sql`, section 8) acts like an unrelated student who tries everything, on **every** table, so a table added in future cannot quietly leak:

- reads every table and fails if any private table returns a row (claims, evidence, handover codes, vectors, logs, email queue, blocks, abuse reports and so on);
- checks the stranger cannot open a hidden report, a claim or its evidence by ID, nor see another person's student ID or email;
- runs a mass `delete` on every table and checks no table lost a row;
- checks no table allows truncate, references or triggers for signed-in users;
- calls every admin function with made-up arguments and checks a student is refused each time.

I proved it can fail by deliberately opening a leak and removing an admin check: both were caught, then removed. Result: 538 database checks, 0 failed.

Still to do in Phase 9, on your real project (these cannot be done from here): the same account-by-account test through the real app with separate student, staff, teacher, admin and signed-out accounts; changing IDs in URLs; uploading oversized and wrong-type files; Brevo and Worker failure behaviour; backups.

## Phase 9, part 3: accessibility and release readiness

- An automated accessibility scan (axe-core, WCAG 2.1 A/AA plus best practices) over 28 screens (public, student and admin) first found 4 issues: low-contrast placeholder logo text, a link name that did not match its visible text, a skipped heading level on report lists, and a claim page with no main heading. All are fixed and the scan now reports **0 violations**. Automated scans catch only part of what matters: keyboard-only and screen-reader use still need a human check.
- Secret scan of the source and the whole git history: no keys, tokens or `.env` files committed.
- Production build passes; no leftover `console.log` or `debugger`.

## Phase 10: deployment kit

Done here: security headers and a content security policy (`public/_headers`, tested against the full browser suites with no blocked requests), install-to-home-screen manifest and placeholder icons, Node version pin, one-paste database setup (`supabase/production_schema.sql`, rebuilt with `bash scripts/build-schema.sh`), and the documents below.

**What only you can do** (accounts, domain, secrets): everything in `docs/DEPLOYMENT.md`.

| Document | For |
| --- | --- |
| `docs/DEPLOYMENT.md` | You: GitHub, production Supabase, Hostinger and Cloudflare domain, Pages, Brevo, Worker, first admin, live test checklist |
| `docs/BACKUP_RECOVERY.md` | You: backups, restore, rollback, leaked keys |
| `docs/USER_GUIDE.md` | Students, staff, teachers (fill in the office details) |
| `docs/ADMIN_GUIDE.md` | Administrators |
| `docs/TECHNICAL.md` | Developers: structure, security model, tests, limits |
| `docs/PHASE6_EMAIL_SETUP.md`, `docs/PHASE8_MATCHING_SETUP.md` | Email and matching setup detail |

Not verified: the production build has never been deployed, and nothing has run against a real Supabase project with real users.

## Before Phase 8

- Run the Phase 5 and Phase 6 checklists on your real project.
- Follow `docs/PHASE6_EMAIL_SETUP.md` (Brevo account, function, secrets, webhook).
- Confirm the approved school email domain with the university and set it.


## Three separate areas

The app has three shells, each with its own navigation. The public website (landing, sign in, register) uses `AppLayout` and the top navbar. Signed-in students, staff and teachers use `PortalShell` (sidebar with Workspace and Personal groups, top bar with search and bell). Administrators use `AdminShell` (Manage, Review, Monitor). Admin pages are never shown inside the student shell.


## Welcome tutorial (onboarding)

New student, staff and teacher accounts see a four-screen welcome tutorial once, at `/welcome`, after they have signed in with a verified email. It is optional:

- **Skip** is in the top right of all four screens. It works at once, with no confirmation, and opens the student dashboard.
- Skipping and finishing all four screens both save `onboarding_completed = true` on the person's profile, so it never returns on the next sign-in or on another device. The database refuses to switch the flag back off.
- It does not replace registration, email verification or any security check. The tutorial page sits behind the same sign-in and verified-email check as the rest of the portal, and administrators never see it.
- If the save fails, the person is still taken to the dashboard. The tutorial may then show once more on a later visit.

**Set up:** run `supabase/migrations/20261130000017_onboarding.sql` in the Supabase SQL editor (it adds the `onboarding_completed` column to `profiles`). Until it is run, nobody sees the tutorial and nothing breaks. Accounts that already exist will see the tutorial once after you run it.

## Dialogs instead of page changes (polish 3)

- **Item details.** Every card on Browse items and My submissions has a **View** button. It opens the full listing (photo, title, Lost or Found, category, description, identifying details, place, date, status) in a dialog over the list. Close it with the X, Escape, or a click outside. "Open full page" is still there for anyone who wants the old page. Links to `/reports/:id` still work.
- **Request to Message.** The red button in that dialog uses the existing message-request workflow (`message_requests`). It shows "Request sent" only after the database accepts it, then turns into a disabled "Request sent" button. A second request to the same person shows the duplicate message from the database. The dialog never shows school emails or student IDs.
- **New report.** **New report** (and Submit a report in the sidebar, and the Overview shortcuts) opens the form in a dialog with sections, required marks, a photo preview, Cancel and Publish. A failed check keeps everything typed. The Publish button is locked while saving, the dialog cannot be dismissed by a stray click while it saves, and Browse items and Overview refresh by themselves afterwards. The `/reports/new` pages still exist for direct links.
- **Notifications.** The bell opens a small popover with the latest items. Clicking one opens a dialog with the title, time, message and one action (for example View claim or View item, which opens the item dialog right there). Opening marks it as read. The Overview and Notifications page behave the same way.
- **Look.** All dialogs share one flat style: white surface, small natural shadow, dark translucent backdrop, no red or white glow, a short fade, and the page behind does not scroll. On a phone they fill the width and scroll inside.
- **Landing page.** The menu is a horizontal bar from 1061px up. Below that the hamburger sits at the right end of the bar, level with the logo, and opens a panel with a dim backdrop. Tap outside or press Escape to close.
- **Tutorial.** Text on the left, artwork on the right; stacked on a phone.

Tests for this live in the browser suite `e2e14` (60 checks).

## Compact marketplace cards (polish 4)

- Item cards are now small product-style tiles: one fixed photo box (4:3 on desktop and tablet, 1:1 on phones) with `object-fit: contain`, so the whole item is always visible and never stretched or cropped. Names wrap to two lines, category, place and date are one line each, and the status and View button share the bottom row. On phones the View button is an eye icon (its name is still "View ..." for screen readers).
- Columns follow the width of the list, not the screen: 2 (phones), 3 (tablets), 4, 5 on laptops and large desktops, 6 on very wide screens. The rule lives in `src/components/reports/ReportGrid.module.css` (container queries). Every list that uses `ReportGrid` follows it: Browse items, My submissions, Saved and the Overview.
- The Browse filter bar is tighter: search, category, sort and Search by photo share one row on desktop, and stack in a compact two-column layout on phones.
- The Overview has a shorter banner, smaller stat tiles (three in a row on phones) and compact "I lost something / I found something" choices.

Tests for this live in the browser suite `e2e15` (78 checks).

## Messenger-style chat and message moderation (polish 5)

- **Layout.** Community Chat and private conversations now fill the page: a slim header with a small avatar and name, tight message bubbles grouped by sender, and a one-line composer that grows as you type. The community rules moved into an info button.
- **Delete for everyone.** Hover a message of yours and use the three dots (or press and hold it on a phone) to choose "Delete for everyone". A confirmation comes first. The text is replaced with "This message was deleted." for everybody, in the database itself. Only the sender can do this.
- **Report message.** On someone else's message the same menu offers "Report message". Pick a reason and optionally add details. The report keeps the message text as it was, who sent it, who reported it, the reason and the time, so deleting the message later does not erase the evidence.
- **Admin: Reported messages** (`/admin/reported-messages`, the old `/admin/abuse` link redirects). Admins see each reported message with the sender's details and report count, who reported it, why, and whether the message is still visible. Actions: Start review, Remove message (community chat), Mark resolved, Dismiss, each with an optional note. A Handled tab keeps the history and a People tab holds reports about people.
- **Security.** Nothing here relies on hidden buttons. `delete_my_message` checks the sender inside the database, direct updates to message tables are not granted to anyone, and the admin list and review functions check the admin role. `supabase/tests/rls_tests.sql` proves a student cannot delete another person's message.
- **Run once:** open the Supabase SQL editor and run `supabase/migrations/20261201000018_message_moderation.sql`. Until it is run, deleting messages and the new admin page will show errors. (`production_schema.sql` already includes it for brand-new projects.)

## Polish 6: installable app, chat filter, stricter matching, handover photo, mascots

- **Installable app (PWA).** The login page, Student Portal and Admin Dashboard can be installed (Chrome/Edge "Install", iOS "Add to Home Screen"). The installed app opens on the login page; signed-in people go straight to their dashboard. The landing page is not part of the app. `public/sw.js` only caches the app shell (scripts, styles, icons) and shows `offline.html` when there is no connection. It never caches Supabase or any signed-in data.
- **Chat filter.** Community chat, private chat and message requests refuse messages with blocked words (list from `message_filter.pdf`, 269 entries; a few ambiguous ones such as "animal" and "trash" are seeded as disabled). It catches capital letters, symbols (`b0b0`), spacing (`s t u p i d`) and repeated letters, but not normal words that merely contain a short bad word. The check lives in the database (trigger), so it cannot be skipped. Admins can add, disable or enable words in the `blocked_words` table (Supabase Table editor); the lookup columns are filled automatically.
- **School email.** All text and checks say `@g.cu.edu.ph`. Change it for a different school with `VITE_SCHOOL_EMAIL_DOMAIN`.
- **Stricter matching.** Items are compared only within the same (or a compatible) category. Each match shows a percentage and a band: 90-100 Very high, 75-89 High, 50-74 Possible, below 50 Not a match (hidden unless nothing else was found). The results show both photos, both categories and a short reason. Settings live in `app_settings`; compatible category pairs live in `category_compat`. Redeploy the Worker so `CLASSIFY_MIN_MARGIN` takes effect.
- **Handover with photo and QR.** Admins scan the student's QR code with the camera (or type the code), see the student, item and claim, add a photo of the handover (preview, replace, remove) and confirm. The record keeps the photo, who confirmed it and when; it is visible on the claim page to the student and admins. The old "Confirm without QR code" button on the claim page still works but records no photo.
- **Your claims.** New sidebar page with every claim, its picture, status, verification note and the next action, plus status filters. The Overview no longer repeats claims or notifications (the bell and the Notifications page are unchanged).
- **Mascot avatars.** Twelve original clay-style mascots. Pick one from Profile > Change avatar. New accounts get a random one; everyone else gets one chosen from their username until they pick. Shown in the sidebar, profile, community chat, private chats and lists.
- **Run once, in order:** `20261201000019_chat_filter.sql`, `20261201000020_stricter_matching.sql`, `20261201000021_handover_photo.sql`, `20261202000022_mascot_avatars.sql`. Then redeploy the Worker and the site.

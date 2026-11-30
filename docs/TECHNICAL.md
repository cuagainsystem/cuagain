# CUAgain technical notes

## Stack

React 19 + TypeScript + Vite, CSS Modules with design tokens, React Router. Supabase (PostgreSQL, Auth, Storage,
Realtime, Edge Functions). Brevo for email (server side only). Cloudflare Pages for the site and Cloudflare Workers AI
(`@cf/google/embeddinggemma-2`) for photo/text matching.

## Folder map

| Path | Holds |
| --- | --- |
| `src/pages` | one folder per area: landing, auth, portal, reports, claims, messages, chat, admin, saved |
| `src/components` | shared pieces (`common`, `navigation`, `forms`, `cards`, `reports`, `claims`) |
| `src/services` | every call to Supabase or the Worker (pages never call the database directly) |
| `src/utils`, `src/types`, `src/hooks`, `src/context`, `src/config` | helpers, types, hooks, auth context, environment |
| `supabase/migrations` | the database, in order. Never edit an applied migration: add a new one |
| `supabase/production_schema.sql` | all migrations joined, for a new empty project (`bash scripts/build-schema.sh`) |
| `supabase/functions/process-email-outbox` | Edge Function that sends queued emails through Brevo |
| `supabase/tests` | database access tests |
| `cloudflare/embedder` | Worker that turns photos/text into vectors |
| `public/_headers`, `public/manifest.webmanifest` | security headers and install-to-home-screen manifest |

## Security model

- **The browser holds only the publishable key.** All protection is in the database, not the interface.
- **Row Level Security on every table** (a test fails if any table lacks it). Anonymous visitors hold no table privileges.
- **Column grants** limit what a signed-in user may change (for example they can never change `role`, `status` or `student_id`).
- **Private data is separated:** `profiles` is public to signed-in users; `profile_private` (student ID, email, role,
  status) is readable only by its owner and administrators.
- **Sensitive actions are `SECURITY DEFINER` functions** that check who is calling (`is_admin()`, ownership,
  `is_active_user()`), with a fixed `search_path`, and `EXECUTE` revoked from everyone except the intended roles.
  A test lists the allowed functions, so a new unreviewed function fails the build.
- **Roles are never taken from sign-up data.** The role follows the chosen user type; promotion is `set_user_role`
  by a super admin only.
- **Files:** two private buckets (`item-images`, `claim-evidence`) with size and type limits, per-user folders, and signed URLs. ID-category photos are never public.
- **QR handover:** a random 64-hex code that carries no personal data; one use; cannot be confirmed by the claimant.
- **Email:** Brevo key lives only as an Edge Function secret. The function is protected by a shared secret header.
- **Matching Worker:** holds no Supabase secrets; it forwards the user's own token, so database rules still apply. Daily limits per user and site-wide.
- **Headers:** CSP, frame blocking, no-sniff, strict referrer, HSTS (`public/_headers`).

## Main data

28 tables. Groups: people (`profiles`, `profile_private`, `avatars`), reports (`reports`, `item_images`, `categories`,
`campus_locations`, `watchlist`), claims (`claims`, `claim_evidence`, `claim_events`, `handover_codes`, `feedback`),
communication (`conversations`, `conversation_members`, `messages`, `message_requests`, `community_messages`,
`user_blocks`, `abuse_reports`), notifications (`notifications`, `notification_preferences`, `email_outbox`),
monitoring (`activity_logs`, `error_logs`), matching (`item_embeddings`, `embedding_usage`), settings (`app_settings`).

Report status: open, under review, claimed, completed. Claim status: pending, under review, more information
required, approved, rejected, completed, cancelled.

## Matching

Vectors (768 numbers) are stored as `real[]` and compared in SQL (dot product of normalised vectors). Comfortable to
about 1,000 open reports; beyond that switch to the `pgvector` extension. Cut-offs `SIMILAR_FROM` and
`VERY_SIMILAR_FROM` are in `src/utils/matching.ts` and must be tuned with `scripts/eval-matching.mjs` on real photos.

## Tests

| Command | What |
| --- | --- |
| `npm run build` | type-check and production build |
| `npm run lint` | oxlint |
| `npm run test:db` | 538 database access checks (needs a local PostgreSQL 15 or newer) |
| `cd cloudflare/embedder && node --experimental-strip-types --test src/handler.test.ts` | 15 Worker tests |

The browser test suites used during development ran against a simulated Supabase and are not part of the repository.
The accessibility scan (axe, WCAG 2.1 AA) found no violations on 28 screens in that simulation.

## Environment variables

`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_SCHOOL_EMAIL_DOMAIN`, `VITE_EMBEDDER_URL` (site, public by nature).
Server side only: `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, `BREVO_SENDER_NAME`, `APP_URL`, `WEBHOOK_SECRET` (Edge Function secrets).

## Known limits

- No offline mode: the manifest lets people add the site to their home screen, but there is no service worker.
- Photo-matching accuracy has not been measured on the real model.
- Keyboard-only and screen-reader use have only been checked by automated scan, not by hand.
- The free Supabase plan pauses after inactivity and has no downloadable daily backups.
- Maps: a controlled list of campus places is used instead of a map, as the roadmap allows.

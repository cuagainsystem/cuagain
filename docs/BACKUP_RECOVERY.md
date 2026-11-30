# Backup and recovery

## What holds your data

| Where | What | Backed up by |
| --- | --- | --- |
| Supabase database | accounts, reports, claims, messages, logs, settings | the backup steps below |
| Supabase Storage | item photos and claim evidence photos | the file backup below (the database backup does **not** include files) |
| GitHub | all the code and every database change (`supabase/migrations`) | GitHub itself |
| Cloudflare Pages | the built website | rebuilt from GitHub at any time |
| Brevo, Cloudflare, Supabase settings | secrets and configuration | you: keep a private note of them (not in GitHub) |

## Back up the database

Supabase paid plans take daily backups you can restore from the dashboard (Database, Backups). On the free
plan you do it yourself.

Weekly, from your computer, with the Supabase CLI installed and the project linked:

```
supabase login
supabase link --project-ref YOUR-PRODUCTION-PROJECT-REF
supabase db dump -f backup-data.sql --data-only
supabase db dump -f backup-roles-and-schema.sql
```

Store the files somewhere private (for example an encrypted drive). They contain student data. Do not put them in
GitHub or a shared chat.

## Back up the photos

Photos live in Storage. In the Supabase dashboard, Storage, open each area and download what you need, or use the
Storage API with a script. If photos are lost, reports still work, but their pictures and claim evidence are gone.
Because evidence is private, keep these copies private too.

## Restore

1. Create a new Supabase project.
2. Run `supabase/production_schema.sql` in its SQL editor (this recreates the structure).
3. Restore the data: `psql "YOUR-NEW-CONNECTION-STRING" -f backup-data.sql` (the connection string is in Supabase,
   Project Settings, Database).
4. Upload the photos back into the same Storage areas using the same paths.
5. Point the website at the new project: change `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in
   Cloudflare Pages and redeploy, update the Supabase redirect URLs, the Brevo function secrets and the Worker.
6. Run the checklist in `docs/DEPLOYMENT.md`, Part I.

Practise this once on a spare project **before** you need it. A backup you have never restored is only a hope.

## Other recovery cases

- **A bad website update:** Cloudflare Pages, Deployments, choose the last good one, **Rollback**.
- **A bad database change:** do not edit the live database by hand. Write a new migration that fixes it, test it on the
  development project, then run it on production.
- **A leaked key:** Supabase (API keys), Brevo (API keys) or Cloudflare (API tokens): create a new key, update where it is used, delete the old one.
- **An account taken over:** Admin, Users, Suspend. Then the person uses "Forgot password".
- **The project is paused (free plan):** Supabase dashboard, **Restore project**. Data is kept.

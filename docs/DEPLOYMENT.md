# Going live: step by step

This is the checklist for putting CUAgain on the internet with your own domain. Do the parts in order.
Everything that needs your accounts, passwords or domain is here, and nothing in this list is done for you yet.

Tick each box as you go. Screens on Cloudflare, Supabase, Brevo and Hostinger change their wording now and
then, so treat the menu names as a guide.

**Keep two separate setups.** Your current Supabase project ("lost and found systen") is your **development**
project. Production gets its **own new** Supabase project, so test data and real student data never mix.

---

## Part A. Accounts you need

- [ ] GitHub account (the code lives here).
- [ ] Cloudflare account (free): hosts the website and the photo-matching Worker, and manages DNS.
- [ ] Supabase account: a **new** project for production.
- [ ] Brevo account (free): sends the emails.
- [ ] Hostinger: where you register the domain.

## Part B. Put the code on GitHub

1. Create a **private** repository on GitHub named `cuagain`.
2. On your computer, in the project folder (unzip the latest `cuagain-phase*.zip` first):
   ```
   git init
   git add .
   git commit -m "CUAgain first release"
   git branch -M main
   git remote add origin https://github.com/YOUR-NAME/cuagain.git
   git push -u origin main
   ```
3. Check on GitHub that no `.env.local` file was uploaded. (It is blocked by `.gitignore`. If you ever see a key
   in GitHub, treat that key as stolen: delete it in Supabase or Brevo and make a new one.)

## Part C. Production Supabase project

1. Supabase, **New project**. Name it `cuagain-production`. Pick the region closest to the Philippines
   (Singapore). Save the database password in a password manager. It is shown only once.
2. Open **SQL Editor**, **New query**. Open the file `supabase/production_schema.sql` from this project, paste all of
   it and press **Run**. It creates every table, rule, function, the two photo storage areas and the starter data in
   one go. Run it **once**, on this new empty project only.
3. Open **Table Editor**: you should see 28 tables, each marked "RLS enabled". Open **Storage**: you should see two private areas, `item-images` and `claim-evidence`.
4. **Project Settings, API**: copy the **Project URL** and the **publishable** key. You need them in Part E.
   Never copy the `service_role` or `secret` key into the website.
5. **Authentication, URL Configuration** (do this after Part F, when you know the domain):
   - Site URL: `https://YOUR-DOMAIN`
   - Redirect URLs: add `https://YOUR-DOMAIN/**`
6. **Authentication, Sign In / Providers, Email**: keep "Confirm email" **on**. Set the minimum password length
   to at least 8.
7. **Authentication, Password security**: turn on "Leaked password protection" if your plan allows it.
8. **Authentication, SMTP settings**: switch on custom SMTP and use Brevo (Part G). Supabase's built-in email
   sender is limited to a handful of emails per hour and is meant only for testing.
9. Set the school email domain (once the university confirms it), in the SQL Editor:
   ```sql
   update public.app_settings set value = 'g.cu.edu.ph' where key = 'allowed_email_domain';
   ```
   Until you do, any email domain is accepted (the email must still start with the 7-digit student ID).

## Part D. Domain

You have two ways. The first is easier to keep tidy.

**Way 1: domain registered at Hostinger, DNS managed by Cloudflare (recommended)**

1. Hostinger: register the domain.
2. Cloudflare: **Add a site**, enter the domain, choose the Free plan. Cloudflare shows you **two nameservers**
   (for example `ada.ns.cloudflare.com`).
3. Hostinger: **Domains, your domain, DNS / Nameservers, Change nameservers**, and paste Cloudflare's two.
4. Wait until Cloudflare says the site is **Active** (minutes to a few hours).
5. Cloudflare, **SSL/TLS**: set the mode to **Full (strict)**. Turn on **Always Use HTTPS**.

**Way 2: keep DNS at Hostinger.** Skip steps 2 to 5 and add the records Cloudflare Pages asks for in Part E
step 6 inside Hostinger's DNS screen. This works, but email records (Part G) must also be added in Hostinger.

## Part E. The website on Cloudflare Pages

1. Cloudflare, **Workers & Pages, Create, Pages, Connect to Git**. Choose the `cuagain` repository.
2. Build settings:
   - Framework preset: **None** (or Vite)
   - Build command: `npm run build`
   - Build output directory: `dist`
3. Environment variables (Production). These are baked into the site when it is built:

   | Name | Value |
   | --- | --- |
   | `VITE_SUPABASE_URL` | Project URL from Part C step 4 |
   | `VITE_SUPABASE_PUBLISHABLE_KEY` | the publishable key |
   | `VITE_SCHOOL_EMAIL_DOMAIN` | `g.cu.edu.ph` (or leave empty until confirmed) |
   | `VITE_EMBEDDER_URL` | the Worker address from Part H (leave empty until then) |

   The `.node-version` file already asks for Node 22.
4. **Save and Deploy.** You get an address like `cuagain.pages.dev`. Open it: the landing page should appear.
5. Changed a variable later? Pages only picks it up on the **next deploy** (Deployments, Retry deployment).
6. **Custom domains, Set up a custom domain**: enter your domain (for example `cuagain.edu.ph` or
   `lostandfound.yourdomain`). With Way 1 Cloudflare adds the DNS record for you and HTTPS is automatic.
7. Make `www` go to the main address: Cloudflare, **Rules, Redirect Rules**, from `www.YOUR-DOMAIN` to
   `https://YOUR-DOMAIN`, status 301.
8. Now go back to Part C step 5 and enter the final domain in Supabase.

The file `public/_headers` adds the security headers (it limits which sites the page may talk to). It already allows
`*.supabase.co` and `*.workers.dev`. If the Worker later gets its own custom address, add that address to the
`connect-src` line in `public/_headers` and deploy again.

## Part F. The first administrator

1. Open the live site, register with your own school email and verify it.
2. Supabase SQL Editor (production project), with your own 7-digit student ID:
   ```sql
   update public.profile_private set role = 'super_admin' where student_id = '1234567';
   ```
3. Sign out and in. The navigation now shows **Admin**.
4. From **Admin, Users** you can make other people administrators ("Change role"). Only a super admin can.
   Use the fewest administrators you can.

## Part G. Emails (Brevo)

Follow `docs/PHASE6_EMAIL_SETUP.md` with the **production** project reference, and set `APP_URL` to
`https://YOUR-DOMAIN`. In addition, for real inboxes:

1. Brevo, **Senders, Domains**: add your domain and **authenticate** it. Brevo gives you DNS records
   (DKIM, and a DMARC/verification record). Add them in Cloudflare DNS, exactly as shown, then press Verify.
   Without this, many emails go to spam.
2. Use a sender such as `no-reply@YOUR-DOMAIN`.
3. In Supabase, **Authentication, SMTP**, enter Brevo's SMTP details (Brevo, SMTP & API shows host, port 587,
   login and an SMTP key). This makes the sign-up verification and password-reset emails come from your domain.
4. Test: register a new account with a real inbox, and use "Forgot password".

## Part H. Photo matching Worker (optional, can wait)

Follow `docs/PHASE8_MATCHING_SETUP.md`, with these production values:

- `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` in `cloudflare/embedder/wrangler.toml`: the **production** project.
- `ALLOWED_ORIGINS`: `https://YOUR-DOMAIN` (no slash at the end).
- Put the Worker address in `VITE_EMBEDDER_URL` (Part E) and redeploy.

If you skip this part, the site works fully; photo matching and "Search by photo" stay switched off.

## Part I. Test the live site (do not skip)

Use two different accounts (two browsers, or one normal and one private window), plus the admin account.

- [ ] Register, verify by email, sign in, sign out, reset a password.
- [ ] Report a lost item with a photo. Report a found item with a campus place.
- [ ] Browse, filter and search for them. Save one.
- [ ] Account 2 claims the found item with an explanation and a private evidence photo.
- [ ] Admin: Claims, request more information. Account 2 replies. Admin approves.
- [ ] Account 2 sees the QR code. Admin: Handover, scan or enter the code, confirm. Account 2 leaves feedback.
- [ ] Account 2 sends a message request; account 1 accepts. Try Block and Report abuse.
- [ ] Notice emails arrive (and not in spam).
- [ ] Open the site on a real phone. Check the layout and try "Add to home screen".
- [ ] Admin: Activity, Errors and Analytics show entries.
- [ ] Try to open a hidden or private page by changing the address: you must see "not found" or be sent away.

Fix whatever fails before telling students.

## Part J. After launch

- Read `docs/BACKUP_RECOVERY.md` and do the first backup now.
- Supabase **free** projects pause after a week with no activity and have no automatic downloadable backups.
  For a real school launch, the paid plan removes both worries.
- Never put the `service_role` key, the Brevo key or the database password in the website variables or in GitHub.
- Keep the development project for testing. Run new migrations there first, then on production.

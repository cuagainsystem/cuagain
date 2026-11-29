# Phase 8, part 3: photo and text matching (Cloudflare Workers AI)

This turns on two things:

- **Possible matches** on your own open reports (lost reports are compared with found reports, and the other way round).
- **Search by photo** on the Browse page (a photo from the phone or computer is compared with open reports; nothing is saved).

It uses the model `@cf/google/embeddinggemma-2` through a small Cloudflare Worker (`cloudflare/embedder`). The Worker holds **no Supabase secrets**: it passes the signed-in user's own token on, so every database rule still applies.

## How it works, in plain words

1. When a report is saved, the app asks the Worker to "index" it. The Worker turns the report's main photo (or, if there is no photo, its title and description) into a list of 768 numbers and stores them through the database.
2. Two items that look alike get numbers that point the same way. The database compares them and returns the closest open reports of the other type, a little boosted when the category is the same.
3. The app hides weak guesses. Above `SIMILAR_FROM` shows "Similar", above `VERY_SIMILAR_FROM` shows "Very similar" (both in `src/utils/matching.ts`).

Photos of **restricted categories** (such as ID cards) are never sent to Cloudflare. Only their words are used.

## Setup (about 20 minutes)

### 1. Run the database migration

Open the Supabase SQL editor and run, in this order, any of these you have not run yet:

1. `supabase/migrations/20261129000014_watchlist_and_feedback.sql`
2. `supabase/migrations/20261129000015_image_matching.sql`

Migration 15 adds two tables (no one can read them directly), the daily limits in `app_settings`, and four functions.

### 2. Deploy the Worker

You need a free Cloudflare account and Node installed.

```bash
cd cloudflare/embedder
npm install
npx wrangler login
```

Edit `wrangler.toml`:

- `SUPABASE_PUBLISHABLE_KEY`: the **publishable** key from Supabase, Project Settings, API. Never the service-role key.
- `ALLOWED_ORIGINS`: the web addresses allowed to call the Worker, separated by commas, no trailing slash. Example: `http://localhost:5173,https://cuagain.pages.dev`.

Then:

```bash
npx wrangler deploy
```

Wrangler prints the Worker address, for example `https://cuagain-embedder.your-name.workers.dev`.

### 3. Tell the app where the Worker is

Add to `.env.local` (and to the environment settings of your host when you deploy):

```
VITE_EMBEDDER_URL=https://cuagain-embedder.your-name.workers.dev
```

Restart `npm run dev`. If this value is empty, matching simply stays off: the "Possible matches" panel is hidden and **Search by photo** is greyed out.

### 4. Measure it on real photos (strongly recommended)

The two cut-offs are placeholders. Make a folder `eval/` with `lost/` and `found/` inside. Put the same item in both with the same file name:

```
eval/lost/black-umbrella.jpg     eval/found/black-umbrella.jpg
eval/lost/blue-bottle.jpg        eval/found/blue-bottle.jpg
eval/lost/blue-bottle.txt        (optional: how the owner would describe it)
```

Add a few items that exist on one side only. Use 15 to 30 items, photographed the way real people would (different angle, different light). Then:

```bash
CF_ACCOUNT_ID=your-account-id CF_API_TOKEN=your-token node scripts/eval-matching.mjs
```

The token needs the "Workers AI" permission (Cloudflare, My Profile, API Tokens). The script prints how often the right item is ranked first and in the top 3 and 5, and suggests values for `SIMILAR_FROM` and `VERY_SIMILAR_FROM`. Copy them into `src/utils/matching.ts`. **Photo-against-photo is expected to score higher than words-against-photo**, so look at both blocks. Do not commit the `eval/` folder (it holds real people's belongings).

## Daily limits

Set in the `app_settings` table (a super admin can read them; change them in the SQL editor):

| Setting | Default | Meaning |
| --- | --- | --- |
| `embedding_limit_per_user_per_day` | 30 | Photo or text indexing and photo searches per person per day (administrators get five times this) |
| `embedding_limit_global_per_day` | 2000 | Total for the whole site per day |

When a limit is reached the app shows a calm message. Cloudflare's free allowance is 10,000 neurons a day; how many neurons one image costs on this model has **not been confirmed**, so watch the Workers AI usage page in the first week and lower the global limit if you get near the allowance. Unused allowance does not carry over.

## Honest limits

- **Accuracy is not measured yet.** Nothing has been run against the real model. Run step 4 before trusting the labels.
- A photo compared with words scores lower than a photo compared with a photo. Lost reports without a photo are matched by words only, which is weaker.
- Scores are computed in the database with plain arithmetic. That is comfortable up to roughly 1,000 open reports (about a second or two for a search). Beyond that, move to the `pgvector` extension (an index makes it instant). The stored numbers can be copied across.
- A person could in theory send a made-up vector for their own report. The impact is small (it changes which reports they see as matches), and the limit above caps abuse.
- These are suggestions. Matching never claims, hides or changes a report by itself.

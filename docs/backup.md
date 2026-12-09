# Weekly database backup

GitHub backs up the whole planning database every **Friday 18:00 (Bangladesh time)**, and keeps each backup for **90 days**.
Job: `.github/workflows/db-backup.yml`. Each backup has three files:

| File | What it holds |
|---|---|
| `planning-public.dump` | every app table with all its data |
| `planning-auth.dump` | the login accounts |
| `row-counts.txt` | how many rows each table had (a quick check) |

## One-time setup (owner)

1. In Supabase, open the project → click **Connect** (top of the page).
2. Choose **Session pooler**, type **URI**. Copy the address. It looks like
   `postgresql://postgres.xqlzctewfakzrsbvshfo:[YOUR-PASSWORD]@aws-0-….pooler.supabase.com:5432/postgres`.
3. Replace `[YOUR-PASSWORD]` with your database password (Supabase → Project Settings → Database; reset it there if you don't know it).
4. In GitHub, open the repository **sfl-planning-tracker** → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**.
5. Name: `SUPABASE_DB_URL` · Secret: the address from step 3 → **Add secret**.
6. Test it: **Actions** tab → **Weekly database backup** → **Run workflow**. After 1–2 minutes it turns green.

## Download a backup

**Actions** → **Weekly database backup** → click a run → under **Artifacts**, click `planning-db-<date>`. It downloads a zip with the three files.

## If the job fails

GitHub emails the owner. The usual reasons: the secret is missing, or the password inside it changed (do steps 1–5 again).

## Restore (only if the data is lost; ask for help)

Restore into Supabase with the PostgreSQL 17 tools:

```
pg_restore --no-owner --clean --if-exists -d "<session pooler address>" planning-public.dump
pg_restore --data-only -d "<session pooler address>" planning-auth.dump
```

Then check the row counts against `row-counts.txt`.

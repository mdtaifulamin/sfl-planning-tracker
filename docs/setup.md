# Setting up the Planning Tracker (one time, about 30 minutes)

You do this once. After that, planners just open the website link and log in.

## 0. Try it first (optional, no setup)

While `src/config.js` is empty, the app runs in **demo mode**: everything works, but data stays in
that one browser and nobody else sees it. Good for a first look.

## 1. Create the free Supabase account and project

1. Go to <https://supabase.com> → **Start your project** → sign up (Google login or email).
2. Click **New project**.
   - Name: `planning-tracker`
   - Database password: click **Generate**, then save it somewhere safe (you rarely need it).
   - Region: **Southeast Asia (Singapore)** (closest to Dhaka).
   - Plan: **Free**.
3. Wait about 2 minutes until the project is ready.

## 2. Create the tables

1. Left menu → **SQL Editor** → **New query**.
2. Open the file `supabase/schema.sql`, copy **all** of it, paste it into the editor.
3. Click **Run**. You should see "Success. No rows returned".
4. Left menu → **Table Editor**: you should now see tables such as `sales_orders`, `styles`, `fabrics`,
   `pos`, `po_items`, `buyers`. Open `buyers`: one row, **HUGO BOSS**, last country **Germany**.

## 3. Logins: only invited planners

1. Left menu → **Authentication** → **Sign In / Providers** (or **Settings**) →
   turn **off** "Allow new users to sign up". Keep **Email** provider on.
2. **Authentication → Users → Add user → Create new user** (or **Send invitation**) for each planner:
   enter their office email and a first password (tick "Auto confirm user").
   Start with yourself.

## 4. Make yourself the admin

The admin is the only person who can archive (delete) a finished SO.

1. **SQL Editor → New query**, paste this, put your own email in, click **Run**:

   ```sql
   update profiles set is_admin = true, name = 'Your Name'
   where user_id = (select id from auth.users where email = 'you@squaregroup.com');
   ```

## 5. Connect the app to the database

1. Left menu → **Project Settings** (gear) → **API** (or **Data API**).
2. Copy **Project URL** and the **anon public** key.
3. Open `src/config.js` and paste them between the quotes:

   ```js
   export const SUPABASE_URL = 'https://xxxxxxxx.supabase.co';
   export const SUPABASE_ANON_KEY = 'eyJhbGciOi...';
   ```

   The anon key is safe to put on a website: the database rules decide what each logged-in
   planner can do, and people without a login can do nothing.

## 6. Put the website online (Cloudflare Pages, free)

Why Cloudflare Pages: free plan with no traffic limit that pauses the site, up to 500 uploads a month,
and you can upload by drag and drop, with no programming tools needed. (Netlify's free plan pauses sites that use up
their monthly credits.)

1. After step 5, make the upload file: run `bash tools/package.sh` (or ask Claude to make it).
   It creates `dist/planning-tracker-site.zip` (about 1 MB).
2. Go to <https://dash.cloudflare.com> → sign up free → left menu **Workers & Pages** →
   **Create application** → **Pages** → **Upload assets** (Drag and drop your files).
3. Project name: `sfl-planning` (this becomes `https://sfl-planning.pages.dev`).
4. Drop the zip file → **Deploy site**. After about a minute the link works.
5. Back in **Supabase → Authentication → URL Configuration**, set **Site URL** to that link.
6. Send the link to the planners. They log in with the email and password you created in step 3.

**Updating the app later:** make a new zip (step 1), then Cloudflare → your project →
**Create new deployment** → drop the zip. Planners just refresh the page.

## Updating an existing database (do this when Claude says an update script is needed)

- **Phase 2 (daily reports):** Supabase → SQL Editor → New query → paste all of `supabase/updates/2026-11-30-phase2.sql` → Run.
  Safe to run more than once. Then upload the new site zip to Cloudflare as in step 6.
- **Phase 3 (archive):** same way with `supabase/updates/2026-12-01-phase3.sql`. Run it **after** the Phase 2 script (never run the
  Phase 2 script again afterwards). Safe to run more than once. Then upload the new site zip.
- **Shipments screen:** same way with `supabase/updates/2026-12-02-shipments.sql` (also `dist/shipments-database-update.sql`).
  Run it **after** the Phase 3 script. Safe to run more than once. Then upload the new site zip. Until it is run, the Shipments
  screen and the Item type / Expected delivery boxes on the Fabric screen cannot save.
- **Shipments week sheet:** same way with `supabase/updates/2026-12-03-shipment-sheet.sql` (also `dist/shipment-sheet-database-update.sql`).
  Run it **after** the Shipments script. Safe to run more than once. Then upload the new site zip. Until it is run, the values you
  type on the week sheet (scan qty, TR, cutting status, corrections, merchandiser) cannot save and the Shipments screen shows an error.
- **Forecast + Shipped file tabs:** same way with `supabase/updates/2026-12-04-forecast.sql` (also `dist/forecast-database-update.sql`).
  Run it **after** the Shipments week sheet script. Safe to run more than once. Then upload the new site zip. Until it is run, the Shipped file
  tab cannot save and the Forecast tab shows Shipped as 0 (it says so at the top); extra columns cannot be added.
- **Edit data screen:** same way with `supabase/updates/2026-12-05-line-edits.sql` (also `dist/line-edits-database-update.sql`).
- **Sewing input notes (remarks + week marks):** same way with `supabase/updates/2026-12-07-sewing-notes.sql`. Without it the Shipment screen still works, but remarks and the ✓ / ✗ week marks cannot be saved.
- **Sewing input per line (Production screen):** same way with `supabase/updates/2026-12-09-sewing-lines.sql`. Without it the sewing input, the two remarks and the ✓ / ✗ on each Production line cannot be saved.
- **Fabric delivery date range (Shipments sheet):** same way with `supabase/updates/2026-12-10-fabric-date-range.sql`. Without it the from – to boxes in the Fab. Del. Date column cannot be saved.
- **User roles (Settings → Users):** `supabase/updates/2026-12-12-user-roles.sql`, then deploy the `admin-users` function (section above).
- **Style "All OK" toggle (Shipments file sheet):** `supabase/updates/2026-12-16-style-ok.sql`.
- **Shipment week opening day (Settings, one for everyone):** `supabase/updates/2026-12-17-app-settings.sql`.
- **Planner weekly routine (Routine tab):** `supabase/updates/2026-12-18-routine.sql`.
- **Pre-production tab:** `supabase/updates/2026-12-19-preproduction.sql`.
- **Store stock screen:** `supabase/updates/2026-12-21-store-stock.sql`. Without it the Store stock screen says the update is missing.
- **Custom reports (report sub-tabs):** `supabase/updates/2026-12-22-custom-reports.sql` (safe to run twice), then deploy the `admin-users` function again
  with the new code of `supabase/functions/admin-users/index.ts` (section below) so the tick can be saved. Then, in Settings › Users, tick
  **Can build reports** for each planner who may make reports (admins always can; read-only users never can). Until the script is run, each
  screen shows a grey "Reports – waiting for database update" pill and the tick is hidden; everything else works as before.
- **Tab access (which groups of tabs each user sees and may change):** `supabase/updates/2026-12-23-tab-access.sql` (safe to run twice; run it **after** the user roles and custom reports scripts),
  then deploy the `admin-users` function again with the new code of `supabase/functions/admin-users/index.ts` (section below) so the Access boxes can be saved. Then, in
  Settings › Users, press **Access** on a user (or use the boxes of *Add a user*): five groups (Planning, Pre-production, Uploads, Fabric & Store, Shipping), each
  **None** (tabs hidden) · **View** (read only) · **Edit** (read & write); **Same as role** goes back to the old behaviour. Existing users stay as they are until you change them.
  What is locked: the database refuses saves in a group the user has only View / None (per table; a table shared by two groups needs Edit in either). What is only hidden: reading,
  because the screens share data, so a hidden tab is hidden in the app, not in the database. Until the script is run the Access boxes are hidden.
- **Speed (indexes):** `supabase/updates/2026-12-15-indexes.sql`.
- **Balance adjustment (Shipments file sheet, Bal. adj. column):** `supabase/updates/2026-12-14-balance-adjust.sql`.
- **SAP consumption (BOM upload):** `supabase/updates/2026-12-13-sap-consumption.sql`. Then drop the SAP BOM export on the Upload screen: its consumption per dozen shows on the Fabric screen (Cons./dz) and the Shipments file sheet, and each shipment's fabric = SAP consumption × qty ÷ 12 for those fabrics.
- **Notes on Excess / Leftover cells (Fabric screen):** same way with `supabase/updates/2026-12-11-fabric-cell-notes.sql`. Without it a note cannot be saved (the pop-up says so).
- **Slim change log (frees most of the database):** same way with `supabase/updates/2026-12-06-slim-log.sql`. Imports are no longer logged, a change keeps only the changed fields, old rows are trimmed to 90 days (Settings does the trimming), and the existing log is cleaned once.
  Run it **after** the forecast script. Safe to run more than once. Then upload the new site zip. Until it is run, the Edit data screen
  cannot save (orders still open normally).

## Adding users from the app (roles and passwords)

Settings → **Users** lets an admin add a user, choose **Admin / Read & write / Read only**, set or reset a password and remove a user.
Two one-time steps make it work on the real database (the demo mode needs neither):

1. **Roles:** SQL Editor → run `supabase/updates/2026-12-12-user-roles.sql` (safe to run twice). From then on a *Read only* user can look at everything but every save is refused by the database itself, and sees a red READ ONLY tag at the top.
2. **The user function** (it holds the secret key, so the browser never sees it): Supabase → **Edge Functions** → **Deploy a new function** → name it exactly `admin-users` → paste the code of `supabase/functions/admin-users/index.ts` → **Deploy**. Nothing else to configure.
   (Or ask Claude to deploy it with the Supabase connector.)

Notes: a new user can sign in at once with the email and password you typed (no email is sent: pass the password on yourself and ask them to keep it private). You cannot remove yourself or lift your own admin rights (so the app is never left without an admin). Removing a user keeps their past changes in the history.

## Everyday notes

- **Pausing:** a free project pauses after 7 days with no use (e.g. long Eid holidays). Supabase
  emails a warning first. To wake it: open supabase.com → your project → **Restore**. No data is lost.
- **Adding a planner later:** step 3.2 again.
- **Backups:** open an SO → **Archive** to download its Excel workbook and restore file; **Orders → Export all to Excel** saves everything at any time.
- **Archiving:** an SO is "Ready to archive" one month after the latest PO-PDF ship date once every PO has its PDF (the admin can also mark it ready). Only the admin can delete it from Supabase, after both files are downloaded and the SO number is typed. **Archived** lists them and restores from the restore file.

**Removing a fabric line (with undo for 15 days):** in the Supabase SQL Editor run `supabase/updates/2026-12-08-removed-fabrics.sql` once
(safe to run again). Then on each SO's Fabric screen every fabric line has a small ✕; removed lines are listed under the table with an Undo button for 15 days.

# vendor/ — third-party libraries, copied unchanged from npm so the app needs no CDN.
To update: `npm install`, then re-run `bash vendor/update.sh`.
- supabase.umd.js — @supabase/supabase-js (sets window.supabase)
- xlsx.mjs — SheetJS 0.18.5 (Excel reader)
- pdf.min.mjs, pdf.worker.min.mjs — pdfjs-dist 4 (PDF reader)

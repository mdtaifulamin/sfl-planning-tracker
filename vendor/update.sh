#!/usr/bin/env bash
# Copies the browser builds of the three libraries from node_modules into vendor/.
set -e; cd "$(dirname "$0")/.."
cp node_modules/@supabase/supabase-js/dist/umd/supabase.js vendor/supabase.umd.js
cp node_modules/xlsx/xlsx.mjs vendor/xlsx.mjs
cp node_modules/exceljs/dist/exceljs.min.js vendor/exceljs.min.js
cp node_modules/pdfjs-dist/build/pdf.min.mjs vendor/pdf.min.mjs
cp node_modules/pdfjs-dist/build/pdf.worker.min.mjs vendor/pdf.worker.min.mjs

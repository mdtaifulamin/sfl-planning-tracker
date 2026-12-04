#!/usr/bin/env bash
# package.sh — makes dist/planning-tracker-site.zip: only the files the website needs
# (index.html, styles.css, manifest.json, sw.js, icons/, src/, vendor/). Upload that zip to Cloudflare Pages (docs/setup.md, step 6).
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf dist && mkdir -p dist/site
cp -r index.html styles.css manifest.json sw.js icons src vendor dist/site/
rm -f dist/site/vendor/update.sh dist/site/vendor/README.md
(cd dist/site && zip -qr ../planning-tracker-site.zip .)
echo "dist/planning-tracker-site.zip ($(du -h dist/planning-tracker-site.zip | cut -f1), $(cd dist/site && find . -type f | wc -l) files)"

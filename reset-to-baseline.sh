#!/bin/sh
# Reset acme-billing to its buggy baseline for a fresh end-to-end acceptance run.
# Restores tracked files to the `baseline` tag and removes anything a fix run
# added (e.g. migrations/), while keeping node_modules and .env (gitignored).
set -e
cd "$(dirname "$0")"
git reset --hard baseline >/dev/null
git clean -fd >/dev/null
echo "acme-billing reset to baseline ($(git rev-parse --short baseline)) — buggy, ready for the next ./fetchsandbox run"

#!/usr/bin/env bash
# Print gate: renders every book with the base ref's print code and with this checkout's, and fails on
# any change to a book's TOC, body headings, order or section text not listed in print-gate.expected.json.
#   scripts/print-gate.sh <drafts.json | --synthetic> [base-ref]   (default base ref: origin/main)
# drafts.json: a nightly backup's OmManualDraft.json. Run from the repo root after npm ci.
set -euo pipefail
input="${1:?usage: scripts/print-gate.sh <drafts.json | --synthetic> [base-ref]}"
ref="${2:-origin/main}"
root="$(pwd)"
work="$(mktemp -d)"
trap 'git -C "$root" worktree remove --force "$work/base" >/dev/null 2>&1 || true; rm -rf "$work"' EXIT
[ "$input" = "--synthetic" ] || input="$(cd "$(dirname "$input")" && pwd)/$(basename "$input")"
git worktree add --detach "$work/base" "$ref" >/dev/null
ln -s "$root/node_modules" "$work/base/node_modules"
# The base may predate the gate: give it this checkout's snapshot script and outline reader.
cp scripts/print-outline-snapshot.ts "$work/base/scripts/"
cp src/lib/print-outline.ts "$work/base/src/lib/"
(cd "$work/base" && npx vite-node --config vitest.config.ts scripts/print-outline-snapshot.ts -- "$input" "$work/base.json")
npx vite-node --config vitest.config.ts scripts/print-outline-snapshot.ts -- "$input" "$work/head.json"
node scripts/print-gate-compare.mjs "$work/base.json" "$work/head.json" print-gate.expected.json

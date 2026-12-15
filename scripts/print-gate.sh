#!/usr/bin/env bash
# Print gate: renders every book with the base ref's print code and with this checkout's, and fails on
# any change to a book's front matter, TOC, body headings, order or section text not waived in
# print-gate.expected.json.
#   scripts/print-gate.sh <--synthetic | drafts.json> [base-ref] [--real]   (default base ref: origin/main)
# --real: drafts.json holds real books; books on the exclusion list are left out, and the run stops if
# the list is missing or incomplete, or if no book is left. The exclusion list is the union of the
# base ref's list and this checkout's.
# The base ref owns the reader, the checker, the expected file and (real mode) the exclusion list, so a
# PR cannot grade itself by changing them. Until the base has the gate, this checkout's copies are used.
# Run from the repo root after npm ci.
set -euo pipefail
input="${1:?usage: scripts/print-gate.sh <--synthetic | drafts.json> [base-ref] [--real]}"
ref="${2:-origin/main}"
real="${3:-}"
root="$(pwd)"
work="$(mktemp -d)"
trap 'git -C "$root" worktree remove --force "$work/base" >/dev/null 2>&1 || true; rm -rf "$work"' EXIT
[ "$input" = "--synthetic" ] || input="$(cd "$(dirname "$input")" && pwd)/$(basename "$input")"
git worktree add --detach "$work/base" "$ref" >/dev/null
ln -s "$root/node_modules" "$work/base/node_modules"

base_has_gate=no
if git -C "$work/base" cat-file -e HEAD:src/lib/print-outline.ts 2>/dev/null && git -C "$work/base" cat-file -e HEAD:scripts/print-outline-snapshot.ts 2>/dev/null; then
  base_has_gate=yes
  echo "print gate: both sides use $ref's reader"
else
  cp scripts/print-outline-snapshot.ts "$work/base/scripts/"
  cp src/lib/print-outline.ts "$work/base/src/lib/"
  [ -f scripts/print-gate-exclusion.mjs ] && cp scripts/print-gate-exclusion.mjs "$work/base/scripts/"
  echo "print gate: $ref has no gate yet; both sides use this checkout's reader"
fi

exclude_base=()
exclude_head=()
if [ "$real" = "--real" ]; then
  list="$root/print-gate.excluded.json"
  if [ "$base_has_gate" = yes ] && git -C "$work/base" cat-file -e HEAD:print-gate.excluded.json 2>/dev/null; then
    git -C "$work/base" show HEAD:print-gate.excluded.json > "$work/excluded.json"
    list="$work/excluded.json"
    echo "print gate: exclusion list from $ref"
  fi
  if [ ! -s "$list" ]; then echo "print gate: exclusion list missing; real books not run"; exit 1; fi
  # Union with this checkout's list, so an exclusion added in this push applies in this push (S13).
  node "$root/scripts/print-gate-exclusion-union.mjs" "$list" "$root/print-gate.excluded.json" "$work/excluded-union.json" || { echo "print gate: exclusion list unusable; real books not run"; exit 1; }
  list="$work/excluded-union.json"
  exclude_base=(--exclude "$list")
  exclude_head=(--exclude "$list")
fi

(cd "$work/base" && npx vite-node --config vitest.config.ts scripts/print-outline-snapshot.ts -- "$input" "$work/base.json" "${exclude_base[@]}")

# Head side: this checkout's print code, read by the base ref's reader and snapshot script.
if [ "$base_has_gate" = yes ]; then
  cp "$work/base/src/lib/print-outline.ts" "$root/src/lib/print-outline.base-reader.ts"
  sed "s#@/lib/print-outline'#@/lib/print-outline.base-reader'#" "$work/base/scripts/print-outline-snapshot.ts" > "$root/scripts/print-outline-snapshot.base.ts"
  trap 'rm -f "$root/src/lib/print-outline.base-reader.ts" "$root/scripts/print-outline-snapshot.base.ts"; git -C "$root" worktree remove --force "$work/base" >/dev/null 2>&1 || true; rm -rf "$work"' EXIT
  npx vite-node --config vitest.config.ts scripts/print-outline-snapshot.base.ts -- "$input" "$work/head.json" "${exclude_head[@]}"
else
  npx vite-node --config vitest.config.ts scripts/print-outline-snapshot.ts -- "$input" "$work/head.json" "${exclude_head[@]}"
fi

compare="$root/scripts/print-gate-compare.mjs"
expected="$root/print-gate.expected.json"
if git -C "$work/base" cat-file -e HEAD:scripts/print-gate-compare.mjs 2>/dev/null; then
  compare="$work/base/scripts/print-gate-compare.mjs"
  git -C "$work/base" show HEAD:print-gate.expected.json > "$work/expected.json" 2>/dev/null || echo '{"books":{}}' > "$work/expected.json"
  expected="$work/expected.json"
  echo "print gate: compared by $ref's own checker and expected file"
fi
node "$compare" "$work/base.json" "$work/head.json" "$expected"

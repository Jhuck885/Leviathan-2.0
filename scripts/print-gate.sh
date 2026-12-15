#!/usr/bin/env bash
# Print gate: renders every book with the base ref's print code and with this checkout's, and fails on
# any change to a book's front matter, TOC, body headings, order or section text not waived in
# print-gate.expected.json.
#   scripts/print-gate.sh <--synthetic | drafts.json> [base-ref] [--real]   (default base ref: origin/main)
# --real: drafts.json holds real books; books in print-gate.excluded.json are left out, and the run
# stops if that list is missing or empty.
# The base side is read and compared by the base ref's own gate files when the base has them, so a PR
# cannot grade itself by changing the reader. Run from the repo root after npm ci.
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

exclude=()
if [ "$real" = "--real" ]; then
  if [ ! -s print-gate.excluded.json ]; then echo "print gate: exclusion list missing; real books not run"; exit 1; fi
  exclude=(--exclude "$root/print-gate.excluded.json")
fi

# Base side: the base ref's snapshot script and reader when it has the gate, else this checkout's
# (the base predates the gate).
base_src="$root"
if git -C "$work/base" cat-file -e HEAD:src/lib/print-outline.ts 2>/dev/null && git -C "$work/base" cat-file -e HEAD:scripts/print-outline-snapshot.ts 2>/dev/null; then
  echo "print gate: base side uses $ref's own reader"
else
  cp scripts/print-outline-snapshot.ts "$work/base/scripts/"
  cp src/lib/print-outline.ts "$work/base/src/lib/"
  echo "print gate: $ref has no gate yet; base side uses this checkout's reader"
fi
(cd "$work/base" && npx vite-node --config vitest.config.ts scripts/print-outline-snapshot.ts -- "$input" "$work/base.json" "${exclude[@]}")
npx vite-node --config vitest.config.ts scripts/print-outline-snapshot.ts -- "$input" "$work/head.json" "${exclude[@]}"

compare="$root/scripts/print-gate-compare.mjs"
expected="$root/print-gate.expected.json"
if git -C "$work/base" cat-file -e HEAD:scripts/print-gate-compare.mjs 2>/dev/null; then
  compare="$work/base/scripts/print-gate-compare.mjs"
  git -C "$work/base" show HEAD:print-gate.expected.json > "$work/expected.json" 2>/dev/null || echo '{"books":{}}' > "$work/expected.json"
  expected="$work/expected.json"
  echo "print gate: compared by $ref's own checker and expected file"
fi
: "$base_src"
node "$compare" "$work/base.json" "$work/head.json" "$expected"

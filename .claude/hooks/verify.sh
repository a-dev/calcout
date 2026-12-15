#!/usr/bin/env bash
set -uo pipefail

input="$(cat)"

[ "$(jq -r '.stop_hook_active // false' <<<"$input")" = "true" ] && exit 0

session="$(jq -r '.session_id // "unknown"' <<<"$input")"
marker="${TMPDIR:-/tmp}/calcout-verify-${session}.pending"
[ -f "$marker" ] || exit 0
rm -f "$marker"

cd "${CLAUDE_PROJECT_DIR:-$(dirname "$0")/../..}" || exit 0

failures=""
run() {
  local label="$1" out
  shift
  if ! out="$("$@" 2>&1)"; then
    failures+="--- ${label} ---
${out}

"
  fi
}

run "bun run css:generate" bun run css:generate
run "bun run format" bun run format
run "bun run lint" bun run lint
run "bun run boundaries" bun run boundaries
run "bun run css:types" bun run css:types

if [ -n "$failures" ]; then
  printf 'Verification failed before stopping. Fix these, then finish:\n\n%s' "$failures" >&2
  exit 2
fi

exit 0

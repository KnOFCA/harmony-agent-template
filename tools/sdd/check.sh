#!/usr/bin/env bash
set -uo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.." || exit 1
source tools/validation/lib.sh
if [[ ${1:-} == --system || ${1:-} == --accept || ${1:-} == --level && ${2:-} != L4 ]]; then
  sdd_require_cmd node || exit 2
  exec node tools/sdd/lint_sdd.mjs "$@"
fi
lint_args=()
if [[ ${1:-} == --deliver ]]; then
  lint_args=("$@")
elif [[ $# == 4 && $1 == --level && $2 == L4 && $3 == --system ]]; then
  lint_args=("$@")
elif (( $# )) && ! [[ $# == 1 && $1 == --fast || $# == 2 && $1 == --level && $2 == L4 ]]; then
  echo 'Invalid arguments' >&2
  exit 1
fi
sdd_require_cmd node
sdd_require_cmd git
sdd_require_cmd bash
if (( SDD_BLOCKED )); then
  bash tools/validation/verify.sh
  [[ $? != 1 ]] || exit 1
  exit 2
fi
export SDD_BASH="$(command -v bash)"
fails=0
blocked=0
run() {
  local label="$1"; shift
  printf '\n===== %s =====\n' "$label"
  "$@"
  local rc=$?
  case "$rc" in
    0) ;;
    2) blocked=$((blocked + 1));;
    *) fails=$((fails + 1));;
  esac
}
run 'SDD lint, Markdown links and evidence provenance' node tools/sdd/lint_sdd.mjs "${lint_args[@]}"
run 'Validator tests' node --test tools/validation/tests/validators.test.mjs tools/validation/tests/governance.test.mjs
run 'Required inputs' bash tools/validation/verify.sh
if [ "${1:-}" != '--fast' ]; then
  run 'Template dry-run' bash tools/validation/dryrun.sh
fi
printf '\n===== FAIL=%s BLOCKED=%s =====\n' "$fails" "$blocked"
if [[ ${1:-} == --deliver ]] && (( fails || blocked )); then echo delivery_ready=false; fi
[ "$fails" -eq 0 ] || exit 1
[ "$blocked" -eq 0 ] || exit 2
if [[ ${1:-} == --deliver ]]; then echo delivery_ready=true; fi
exit 0

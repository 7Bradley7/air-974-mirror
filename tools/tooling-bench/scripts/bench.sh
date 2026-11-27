#!/usr/bin/env bash
# Times every candidate tool on the generated corpus. Usage: npm run bench
set -u
runs=${RUNS:-5}
time_it() {
  local label=$1; shift
  local ts=()
  for _ in $(seq 1 "$runs"); do
    local s; s=$(date +%s%N)
    "$@" >/dev/null 2>&1
    local e; e=$(date +%s%N)
    ts+=($(( (e - s) / 1000000 )))
  done
  local med; med=$(printf "%s\n" "${ts[@]}" | sort -n | awk '{a[NR]=$1} END{print a[int((NR+1)/2)]}')
  printf "%-45s median %6s ms   runs: %s\n" "$label" "$med" "$(printf "%s " "${ts[@]}")"
}

echo "== Machine: $(nproc) CPU, Node $(node -v)"
echo "== Unit tests (30 files, 720 tests)"
time_it "vitest run" npx vitest run
time_it "vitest run --no-isolate" npx vitest run --no-isolate
time_it "jest + @swc/jest" npx jest
time_it "vitest, 1 file" npx vitest run tests/room-01.test.ts
time_it "jest, 1 file" npx jest tests/room-01.test.ts

echo "== Lint / format / typecheck (231 files, ~36k lines)"
time_it "eslint (typescript-eslint recommended)" npx eslint src tests lint-sample
time_it "eslint (type-aware)" npx eslint -c eslint.typed.config.js src tests lint-sample
time_it "prettier --check" npx prettier --check src tests lint-sample
time_it "biome check (lint + format)" npx biome check
time_it "oxlint" npx oxlint src tests lint-sample
time_it "tsc --noEmit" npx tsc --noEmit

echo "== End-to-end (console + 3 emulated phones)"
time_it "playwright test" npx playwright test

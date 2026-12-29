#!/usr/bin/env bash
set -euo pipefail

update="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)/update.sh"
workdir="$(mktemp -d)"
trap 'rm -f "$workdir"/{.env,git,docker,calls} && rmdir "$workdir"' EXIT
cd "$workdir"

# Give the updater only the stubs, even if the machine has Docker installed.
for tool in git docker; do
  cat > "$tool" <<'EOF'
#!/bin/bash
echo "${0##*/} $*" >> calls
EOF
  chmod +x "$tool"
done

expected=$'git stash\ngit pull\ndocker compose down\ndocker compose pull'
unset USE_WEBSERVER
for webserver in default true false; do
  : > .env
  if [[ $webserver != default ]]; then
    echo "USE_WEBSERVER=$webserver" > .env
  fi
  start="docker compose --profile with-webserver up -d --force-recreate"
  if [[ $webserver == false ]]; then
    start="docker compose up -d --force-recreate"
  fi

  : > calls
  PATH="$PWD" "$BASH" "$update" > /dev/null
  [[ $(<calls) == "$expected"$'\n'"$start" ]]

  : > calls
  output=$(PATH="$PWD" "$BASH" "$update" --no-start)
  [[ $(<calls) == "$expected" ]]
  [[ $output == *"$start"* && $output != *"Services are running"* ]]
done

# A mistyped flag must fail before the update changes anything.
: > calls
if PATH="$PWD" "$BASH" "$update" --no-strat 2>/dev/null; then exit 1; fi
[[ ! -s calls ]]
echo "Update script checks passed"

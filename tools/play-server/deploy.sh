#!/usr/bin/env bash
# Builds what is checked out and puts it on a machine that setup.sh has made ready.
#
#   tools/play-server/deploy.sh me@machine play.example.com
#
# Each version has a folder of its own, and `current` leads to the newest. Nothing is deleted. Starting the new one asks
# for the password on that machine: games being played are saved, and their pages ask to be loaded again.

set -euo pipefail

HOST="${1:-}"
DOMAIN="${2:-}"
ROOT=/srv/civ-play

fail() { echo "deploy: $*" >&2; exit 1; }

[ -n "$HOST" ] && [ -n "$DOMAIN" ] || fail "say where: tools/play-server/deploy.sh me@machine play.example.com"
[[ "$HOST" != -* ]] || fail "$HOST isn't a machine."
cd "$(dirname "$0")/../.."
[ -z "$(git status --porcelain --untracked-files=no)" ] || fail "there are changes that aren't committed."
ssh "$HOST" "test -w $ROOT/releases" || fail "$HOST isn't ready: run setup.sh there first."

npm run build
node tools/server.js --build

VERSION="$(node -p 'require("./build.json").version')"
ENCODED="$(node -p 'encodeURIComponent(require("./build.json").version)')"
NAME="$(date -u +%Y%m%d-%H%M%S)-$(git rev-parse --short HEAD)"
INDEX="$(mktemp)"
trap 'rm -f "$INDEX"' EXIT

# As civ.one's deploy does: a browser that kept the last version's script would be refused as of another version.
sed -e "s#dist/app\.css#dist/app.css?v=$ENCODED#" -e "s#dist/frontend\.js#dist/frontend.js?v=$ENCODED#" index.html > "$INDEX"
chmod 644 "$INDEX"

echo "== Uploading $VERSION"
# The server's own maps go too, so that its log says where in the source something failed.
rsync -rtz --include='/dist/server/*.map' --exclude='*.map' --exclude='/dist/map3d-debug.*' dist favicon.ico "$HOST:$ROOT/releases/$NAME/"
rsync -tz --perms "$INDEX" "$HOST:$ROOT/releases/$NAME/index.html"
echo "== Starting it"
# The password first: without it the old version stays the one that starts.
ssh -t "$HOST" "sudo -v && cd $ROOT && ln -sfn releases/$NAME next && mv -T next current && sudo systemctl restart civ-play"

for _ in $(seq 1 15); do
  if STATUS="$(curl -fsS --max-time 5 "https://$DOMAIN/status" 2> /dev/null)" && [[ "$STATUS" == *"\"$VERSION\""* ]]; then
    echo "== Running: $STATUS"
    exit 0
  fi
  sleep 2
done

fail "it isn't answering as $VERSION. On $HOST: sudo journalctl -u civ-play -n 50"

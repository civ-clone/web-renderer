#!/usr/bin/env bash
# Makes an Ubuntu or Debian machine that has nginx, certbot and Node 22+ ready for the server for games between people
# (#165). Run once, as root, on that machine: it can be run again, and leaves the key and the games as they are.
# docs/dedicated-host.md says what each setting is for.
#
#   sudo bash setup.sh play.example.com
#
# It changes: a user (civ-play), /srv/civ-play, /etc/civ-play.env, civ-play.service, an nginx site, a certificate,
# /usr/local/sbin/civ-play-room, and /swapfile where the machine has no swap. It changes no other site or service, but
# asks nginx to read its settings again once they have been checked.

set -euo pipefail

DOMAIN="${1:-}"
# Who uploads new versions: whoever ran sudo, unless said.
UPLOADER="${UPLOADER:-${SUDO_USER:-root}}"
PORT="${PORT:-8090}"
MAX_GAMES="${MAX_GAMES:-2}"
# For every game and the server together. A late game takes up to 580 MB.
MEMORY_MAX="${MEMORY_MAX:-1500M}"
# Whether games can be made from the server's own page, by whoever has the key. Without it, only on this machine.
WEB_ROOMS="${WEB_ROOMS:-0}"
SWAP_GB=2
# What making the swap has to leave free on the disk, for everything else that writes to it.
LEAVE_GB=5

ROOT=/srv/civ-play
UNIT=/etc/systemd/system/civ-play.service
# The last by name: where no site says it is the default, nginx has the first one answer for names that none has.
SITE=/etc/nginx/sites-available/zz-civ-play
LINK=/etc/nginx/sites-enabled/zz-civ-play
CERT="/etc/letsencrypt/live/$DOMAIN"

fail() { echo "setup: $*" >&2; exit 1; }
say() { echo "== $*"; }

[ "$(id -u)" -eq 0 ] || fail "run this with sudo."
[[ "$DOMAIN" =~ ^[a-z0-9-]+(\.[a-z0-9-]+)+$ ]] || fail "say which address, such as: sudo bash setup.sh play.example.com"

id -u "$UPLOADER" > /dev/null 2>&1 || fail "there is no user $UPLOADER."
if [ "$UPLOADER" = root ]; then
  fail "say who uploads new versions, as this was run as root itself: UPLOADER=somebody bash setup.sh $DOMAIN"
fi

# systemd takes no notice of a limit it can't read, and there would be none.
[[ "$MEMORY_MAX" =~ ^[1-9][0-9]*[MG]$ ]] || fail "MEMORY_MAX is a number with M or G after it, such as 1500M, not '$MEMORY_MAX'."
[[ "$MAX_GAMES" =~ ^[1-9][0-9]*$ ]] || fail "MAX_GAMES is a whole number, not '$MAX_GAMES'."
[[ "$PORT" =~ ^[1-9][0-9]{3,4}$ ]] && [ "$PORT" -ge 1024 ] && [ "$PORT" -le 65535 ] || fail "PORT is a number from 1024 to 65535, not '$PORT'."

[[ "$WEB_ROOMS" =~ ^[01]$ ]] || fail "WEB_ROOMS is 1 or 0, not '$WEB_ROOMS'."

for tool in nginx certbot node openssl curl systemctl rsync ss findmnt; do
  command -v "$tool" > /dev/null || fail "$tool isn't installed."
done

NODE="$(readlink -f "$(command -v node)")"
case "$NODE" in
  /home/* | /root/*) fail "$NODE is in somebody's own folder, which the service can't see: install Node for the whole machine." ;;
esac
[ "$("$NODE" -p 'process.versions.node.split(".")[0]')" -ge 22 ] || fail "Node 22 or later is needed."
PLUGINS="$(certbot plugins 2> /dev/null)" || true
[[ "$PLUGINS" == *"* nginx"* ]] || fail "certbot's part for nginx isn't installed (python3-certbot-nginx)."

getent ahostsv4 "$DOMAIN" > /dev/null || fail "$DOMAIN doesn't lead anywhere yet: add it to the DNS first."
if getent -A ahostsv6 "$DOMAIN" | grep -v '^::ffff:' > /dev/null; then
  fail "$DOMAIN has an IPv6 address (AAAA) too, which this doesn't set up: take that out of the DNS."
fi

systemctl is-active --quiet nginx || fail "nginx isn't running."
nginx -t 2> /dev/null || fail "nginx's settings already have a mistake in them (nginx -t): nothing was changed."
# All of nginx's settings but this site's own.
OTHERS="$(nginx -T 2> /dev/null | awk -v ours="$LINK:" '/^# configuration file /{skip = ($4 == ours)} !skip')"
if sed 's/#.*//' <<< "$OTHERS" | tr '\n' ' ' | grep -oE 'server_name[[:space:]][^;]*' | tr -s '[:space:]' '\n' | grep -xF "$DOMAIN" > /dev/null; then
  fail "another of nginx's sites already has the name $DOMAIN: take it out of there first."
fi

for port in 80 443; do
  if HELD="$(ss -ltnpH "sport = :$port")" && [ -n "$HELD" ] && grep -qv '"nginx"' <<< "$HELD"; then
    fail "something other than nginx is using port $port."
  fi

  # Where the others listen on one address only, or on IPv6's for both, this site wouldn't be reached, or nginx
  # couldn't start again with it, though nginx -t passes.
  if [ -n "$HELD" ] && ! grep -F " 0.0.0.0:$port " <<< "$HELD" > /dev/null; then
    fail "nginx's other sites don't listen on 0.0.0.0:$port, as this one would: it has to be set up by hand."
  fi
done

if ! grep -qsx "Environment=PORT=$PORT" "$UNIT" && [ -n "$(ss -ltnH "sport = :$PORT")" ]; then
  fail "something else is using port $PORT: choose another with PORT=…"
fi

say "User and folders"
id civ-play > /dev/null 2>&1 || useradd --system --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin civ-play
# The uploader's to write to. The server only reads them.
install -d -o "$UPLOADER" -g "$(id -gn "$UPLOADER")" -m 755 "$ROOT" "$ROOT/releases"

say "The key that games are made with"
if ! grep -qs '^CREATE_KEY=.' /etc/civ-play.env; then
  KEY="$(openssl rand -hex 32)"
  (umask 077 && echo "CREATE_KEY=$KEY" > /etc/civ-play.env)
fi

# Without it the rest still works, so a failure here is said and gone past.
swap() {
  local new=/swapfile.civ-play.new free
  free="$(df --output=avail -BG / | tail -1 | tr -dc '0-9')"

  if [ -e /swapfile ]; then
    echo "There is a /swapfile that isn't in use: left alone."
    return 1
  fi

  if [ "$free" -lt $((SWAP_GB + LEAVE_GB)) ]; then
    echo "The disk has only $free GB free."
    return 1
  fi

  rm -f "$new"
  if ! (umask 077 && fallocate -l "${SWAP_GB}G" "$new" && mkswap "$new" > /dev/null) || ! mv "$new" /swapfile; then
    rm -f "$new"
    return 1
  fi

  if ! swapon /swapfile; then
    rm -f /swapfile
    return 1
  fi

  if ! grep -qE '^/swapfile[[:space:]]' /etc/fstab; then
    # On a line of its own, where the last one there has no end.
    if [ -s /etc/fstab ] && [ -n "$(tail -c1 /etc/fstab)" ]; then echo >> /etc/fstab; fi
    echo '/swapfile none swap sw 0 0' >> /etc/fstab
  fi
}

if [ -z "$(swapon --show --noheadings)" ]; then
  say "Swap ($SWAP_GB GB)"
  swap || echo "WARNING: no swap was made. The rest goes on without it."
fi

say "The service"
cat > "$UNIT" << UNIT
[Unit]
Description=civ-clone, games between people
After=network.target
ConditionPathExists=$ROOT/current/dist/server/server.js

[Service]
User=civ-play
ExecStart=$NODE --enable-source-maps $ROOT/current/dist/server/server.js
Environment=NODE_ENV=production
Environment=HOST=127.0.0.1
Environment=PORT=$PORT
Environment=ADDRESS=https://$DOMAIN
Environment=DATA_DIR=/var/lib/civ-play
Environment=PROXIED=1
Environment=MAX_GAMES=$MAX_GAMES
EnvironmentFile=/etc/civ-play.env
Restart=always
RestartSec=5
# Every game is saved first, and the computer's turns have a minute to end.
TimeoutStopSec=120

# The machine's other services come first. A game that is stopped for its memory comes back from its save, and
# doesn't take the server or the other games with it.
MemoryMax=$MEMORY_MAX
MemorySwapMax=512M
OOMScoreAdjust=500
OOMPolicy=continue
CPUWeight=50
TasksMax=200

# It writes to its own folder, and speaks only to what is on this machine: nginx.
StateDirectory=civ-play
StateDirectoryMode=0700
UMask=0077
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
PrivateDevices=yes
ProtectKernelTunables=yes
ProtectKernelModules=yes
ProtectControlGroups=yes
NoNewPrivileges=yes
CapabilityBoundingSet=
RestrictSUIDSGID=yes
RestrictNamespaces=yes
RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6
IPAddressDeny=any
IPAddressAllow=localhost

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable civ-play 2> /dev/null

say "A command to make a game: civ-play-room"
cat > /usr/local/sbin/civ-play-room << ROOM
#!/usr/bin/env bash
# Makes a game, and says its link: sudo civ-play-room [people] [computer players], or what the server takes, as JSON.
set -euo pipefail
. /etc/civ-play.env
case "\${1:-}" in
  {*) asked="\$1" ;;
  *) asked="{\"people\":\${1:-2},\"computers\":\${2:-2}}" ;;
esac
# The key goes in by a pipe, so that it isn't in the list of what is running.
printf 'Authorization: Bearer %s\n' "\$CREATE_KEY" |
  curl -sS --fail-with-body -H @- --data-binary "\$asked" http://127.0.0.1:$PORT/rooms
ROOM
chmod 700 /usr/local/sbin/civ-play-room

# Puts what it is given in place as the site, or puts back what was there if nginx won't have it.
site() {
  local before=""
  if [ -e "$SITE" ]; then before="$(mktemp)"; cp "$SITE" "$before"; fi
  cat > "$SITE"
  ln -sfn "$SITE" "$LINK"

  if ! nginx -t 2> /dev/null; then
    nginx -t || true
    if [ -n "$before" ]; then cp "$before" "$SITE"; else rm -f "$LINK" "$SITE"; fi
    fail "nginx wouldn't take the site, so it was put back as it was."
  fi

  if [ -n "$before" ]; then rm -f "$before"; fi
  systemctl reload nginx
}

if [ ! -e "$CERT/fullchain.pem" ]; then
  say "The certificate"
  site << NGINX
server {
    listen 80;
    server_name $DOMAIN;
    return 404;
}
NGINX
  if ! certbot certonly --nginx --cert-name "$DOMAIN" -d "$DOMAIN" --deploy-hook 'systemctl reload nginx'; then
    rm -f "$LINK" "$SITE"
    systemctl reload nginx
    fail "no certificate was made, so the site was taken out again. Run this again once what certbot says is put right."
  fi
fi

# SECURITY: what opens making games to the internet, only where whoever runs this asks for it. The server still wants its
# key, takes requests from no other site's page, and lets one address be wrong ten times in ten minutes.
if [ "$WEB_ROOMS" = 1 ]; then
  ROOMS="# Games are made from the server's page too, with the key: WEB_ROOMS=1.
        proxy_pass http://127.0.0.1:$PORT;"
else
  ROOMS="# Games are made on this machine only, with civ-play-room.
        return 404;"
fi

say "The site"
site << NGINX
server {
    listen 80;
    server_name $DOMAIN;
    return 301 https://\$host\$request_uri;
}

server {
    listen 443 ssl;
    server_name $DOMAIN;
    access_log /var/log/nginx/$DOMAIN.access.log;

    ssl_certificate $CERT/fullchain.pem;
    ssl_certificate_key $CERT/privkey.pem;
    include /etc/letsencrypt/options-ssl-nginx.conf;
    ssl_dhparam /etc/letsencrypt/ssl-dhparams.pem;

    client_max_body_size 16k;
    gzip on;
    gzip_min_length 1024;
    gzip_types text/css text/javascript application/json image/svg+xml;

    # The server counts connections by who nginx heard from, which is the last address in this.
    proxy_set_header Host \$host;
    proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
    proxy_http_version 1.1;

    location / {
        proxy_pass http://127.0.0.1:$PORT;
    }

    # The players' connections. The server asks each whether it is there every 25 seconds.
    location = /play {
        proxy_pass http://127.0.0.1:$PORT;
        # Again: a place with any of its own has none of those above.
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_read_timeout 90s;
    }

    location = /rooms {
        $ROOMS
    }
}
NGINX

# Run again with other settings: what is being played is saved, and comes back.
systemctl try-restart civ-play

say "Done"
if [ -e "$ROOT/current/dist/server/server.js" ]; then
  echo "If it isn't running: sudo systemctl start civ-play"
else
  echo "Next, from a checkout of web-renderer: tools/play-server/deploy.sh <user>@<this machine> $DOMAIN"
fi

if [ "$WEB_ROOMS" = 1 ]; then
  echo "Games can be made at https://$DOMAIN/?multiplayer=1 with the key, which this shows: sudo grep CREATE_KEY /etc/civ-play.env | awk -F= '{print \$2}'"
fi

#!/bin/sh
# Point mobile/.env at the Mac's current Wi-Fi IP so Expo Go on a
# phone can reach the locally-running backend.
#
# Usage (from repo root or anywhere):
#   ./mobile/scripts/set-lan-ip.sh [port]
#
# Port defaults to 8088.

set -e

PORT="${1:-8088}"
IP="$(ipconfig getifaddr en0 2>/dev/null || true)"
if [ -z "$IP" ]; then
  IP="$(ipconfig getifaddr en1 2>/dev/null || true)"
fi
if [ -z "$IP" ]; then
  echo "Could not detect LAN IP on en0 / en1. Are you on Wi-Fi?" >&2
  exit 1
fi

ENV_FILE="$(cd "$(dirname "$0")/.." && pwd)/.env"
URL="http://${IP}:${PORT}"

if [ ! -f "$ENV_FILE" ]; then
  echo "$ENV_FILE not found — copy from .env.example first." >&2
  exit 1
fi

if grep -q '^EXPO_PUBLIC_API_BASE_URL=' "$ENV_FILE"; then
  # Portable sed -i for macOS (BSD) and Linux (GNU).
  sed -i.bak "s|^EXPO_PUBLIC_API_BASE_URL=.*|EXPO_PUBLIC_API_BASE_URL=${URL}|" "$ENV_FILE"
  rm -f "${ENV_FILE}.bak"
else
  printf '\nEXPO_PUBLIC_API_BASE_URL=%s\n' "$URL" >> "$ENV_FILE"
fi

echo "EXPO_PUBLIC_API_BASE_URL set to ${URL}"
echo "Restart Expo with: npx expo start -c"

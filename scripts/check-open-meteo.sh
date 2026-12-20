#!/usr/bin/env bash
# Quick health check for the Open-Meteo API.
# Usage: scripts/check-open-meteo.sh [lat] [lon]

LAT="${1:-22.3193}"
LON="${2:-114.1694}"
URL="https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LON}&current=temperature_2m"

if RESPONSE=$(curl -sf --max-time 10 "$URL") && echo "$RESPONSE" | jq -e '.current.temperature_2m != null' >/dev/null; then
  TEMP=$(echo "$RESPONSE" | jq -r '.current.temperature_2m')
  echo "✅ Open-Meteo UP — got temperature ${TEMP}°C for ${LAT},${LON}"
else
  CODE=$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "$URL")
  echo "❌ Open-Meteo DOWN or bad response (HTTP ${CODE:-no response})"
  exit 1
fi

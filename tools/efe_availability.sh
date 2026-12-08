#!/usr/bin/env bash
# Reconcile one persistent incident against the actual published data.
set -euo pipefail
day=$(TZ=America/Santiago date +%F)
clock=$(TZ=America/Santiago date +%H%M)
title='EFE: horarios diarios no disponibles'
tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT
# Read the remote main branch, never the uncommitted extraction.
gh api "repos/$GITHUB_REPOSITORY/contents/efe-trips.json?ref=main" --jq .content | base64 --decode > "$tmp"
if python3 -c 'import json,sys; d=json.load(open(sys.argv[1])); sys.exit(not (d.get("date")==sys.argv[2] and d.get("trips") and d.get("tripCount")==len(d["trips"])))' "$tmp" "$day"; then
  valid=true
else
  valid=false
fi
# Exact title and bot author prevent accidental modification of user issues.
numbers=$(gh issue list --repo "$GITHUB_REPOSITORY" --state open --author 'app/github-actions' --limit 100 --json number,title --jq '.[] | select(.title == "EFE: horarios diarios no disponibles") | .number')
if [ "$valid" = true ]; then
  for number in $numbers; do
    gh issue close "$number" --repo "$GITHUB_REPOSITORY" --comment "Horarios EFE publicados y vigentes para $day. Incidencia recuperada automáticamente."
  done
elif (( 10#$clock >= 530 )); then
  echo "::warning::EFE sin datos vigentes para $day después de las 05:30"
  if [ -z "$numbers" ]; then
    gh issue create --repo "$GITHUB_REPOSITORY" --title "$title" --body "No hay horarios EFE vigentes para $day después de las 05:30 (America/Santiago). Las recuperaciones automáticas continúan hasta las 21:00. Ejecución: https://github.com/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID. Se cerrará cuando se publique un itinerario vigente."
  fi
fi

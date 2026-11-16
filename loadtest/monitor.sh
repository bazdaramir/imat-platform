#!/usr/bin/env bash
# Samples container CPU/RAM and Postgres connections every 5 s while a load test runs.
#   bash loadtest/monitor.sh loadtest/out/metrics.csv   (Ctrl-C or kill to stop)
set -u
OUT="${1:-loadtest/out/metrics.csv}"
PROJECT="${COMPOSE_PROJECT_NAME:-imat}"
mkdir -p "$(dirname "$OUT")"
echo "ts,container,cpu_pct,mem_mib,pg_total,pg_active,pgb_cl_active,pgb_sv_active" > "$OUT"
while true; do
  ts=$(date +%s)
  pg_total=$(docker exec "${PROJECT}-postgres-1" psql -U imat -d imat -Atc "select count(*) from pg_stat_activity where datname='imat'" 2>/dev/null || echo "")
  pg_active=$(docker exec "${PROJECT}-postgres-1" psql -U imat -d imat -Atc "select count(*) from pg_stat_activity where datname='imat' and state='active'" 2>/dev/null || echo "")
  docker stats --no-stream --format '{{.Name}},{{.CPUPerc}},{{.MemUsage}}' 2>/dev/null | grep "^${PROJECT}-" | while IFS=, read -r name cpu mem; do
    cpu=${cpu%\%}
    used=${mem%% /*}
    case "$used" in
      *GiB) mib=$(awk "BEGIN{print ${used%GiB}*1024}") ;;
      *MiB) mib=${used%MiB} ;;
      *KiB) mib=$(awk "BEGIN{print ${used%KiB}/1024}") ;;
      *) mib=0 ;;
    esac
    echo "$ts,$name,$cpu,$mib,$pg_total,$pg_active,," >> "$OUT"
  done
  sleep 5
done

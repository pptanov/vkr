#!/bin/sh
set -e

echo "Waiting for database..."
i=0
while [ "$i" -lt 60 ]; do
  if python -c "
import socket
s = socket.socket()
s.settimeout(2)
try:
    s.connect(('${POSTGRES_HOST:-db}', int('${POSTGRES_PORT:-5432}')))
    s.close()
    raise SystemExit(0)
except Exception:
    raise SystemExit(1)
" 2>/dev/null; then
    echo "Database port is open."
    break
  fi
  i=$((i + 1))
  sleep 1
done

# If a custom command is passed (e.g. celery worker), run it directly.
# Otherwise run the default gunicorn server.
if [ "$#" -gt 0 ]; then
  # For the main backend container, still run migrations
  # For workers, skip migrations (backend container handles it)
  echo "Running custom command: $@"
  exec "$@"
fi

python manage.py migrate --noinput
python manage.py collectstatic --noinput --clear

exec gunicorn attentio_django_backend.wsgi:application \
  --bind 0.0.0.0:8000 \
  --workers "${GUNICORN_WORKERS:-2}" \
  --timeout 600 \
  --access-logfile - \
  --error-logfile - \
  --access-logformat '%(h)s %(l)s %(u)s %(t)s "%(r)s" %(s)s %(b)s "%(f)s" "%(a)s" %(L)ss request_id=%({x-request-id}i)s' \
  --max-requests 1000 \
  --max-requests-jitter 100 \
  --graceful-timeout 30

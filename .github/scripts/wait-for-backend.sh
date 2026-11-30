#!/bin/bash
# Runs on the server (piped over ssh by the deploy workflow): waits up to two
# minutes for the backend container's health check to pass, and fails with
# its recent logs if it doesn't.
cd ~/mosaic-app
status=starting
for attempt in $(seq 1 40); do
  status=$(docker inspect -f '{{.State.Health.Status}}' "$(docker-compose ps -q backend)" 2>/dev/null || echo missing)
  if [ "$status" = healthy ]; then
    echo "backend is healthy"
    exit 0
  fi
  sleep 3
done
echo "backend is not healthy after 2 minutes: $status"
docker-compose logs --tail 50 backend
exit 1

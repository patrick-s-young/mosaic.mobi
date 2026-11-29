#!/bin/sh
# Starts the backend as the unprivileged node user. It runs as root only long
# enough to give that user the video volume: versions before this one ran as
# root, so files they wrote there are owned by root. The bundled demo asset is
# a bind mount from the host and is left alone.
set -e
VOLUME=/var/lib/video

if [ "$(id -u)" = "0" ]; then
  find "$VOLUME" -xdev -path "$VOLUME/330055" -prune -o ! -user node -exec chown node:node {} + \
    || echo "entrypoint: couldn't change the owner of some files in $VOLUME"
  exec su-exec node "$@"
fi
exec "$@"

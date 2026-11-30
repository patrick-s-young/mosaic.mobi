#build stage: compiles the TypeScript
FROM node:22-alpine AS build-stage
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . ./
RUN npm run build

#location stage: DB-IP's free country database (CC BY 4.0), so the server can
#look up an upload's country without sending the address anywhere. This
#month's, or last month's early in a month before the new one is out. A failed
#download doesn't fail the build: uploads just won't record a country, and the
#backend says so in its log when it starts.
FROM node:22-alpine AS geo-stage
WORKDIR /geo
RUN set -o pipefail; \
    for month in $(date -u +%Y-%m) $(date -u -d "@$(( $(date -u +%s) - 20 * 86400 ))" +%Y-%m); do \
      wget -q -T 60 -O - "https://download.db-ip.com/free/dbip-country-lite-$month.mmdb.gz" | gunzip > dbip-country-lite.mmdb \
        && echo "location database: $month" && break; \
      rm -f dbip-country-lite.mmdb; \
    done; \
    true

#production stage: the compiled server and its runtime dependencies only
FROM node:22-alpine AS production-stage
ENV NODE_ENV=production
# su-exec lets the entrypoint drop from root to the node user. FFmpeg and
# ffprobe come from Alpine, which keeps them patched.
RUN apk add --no-cache su-exec ffmpeg
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build-stage /app/dist ./dist
COPY --from=geo-stage /geo ./geo
COPY public ./public
COPY entrypoint.sh /usr/local/bin/mosaic-entrypoint.sh
RUN chmod +x /usr/local/bin/mosaic-entrypoint.sh && mkdir -p /var/lib/video && chown node:node /var/lib/video
EXPOSE 3001
# compose shows the container as unhealthy, and the deploy fails, if the server
# stops answering or can't write to the video volume
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:3001/health || exit 1
ENTRYPOINT ["mosaic-entrypoint.sh"]
CMD ["node", "dist/server.js"]

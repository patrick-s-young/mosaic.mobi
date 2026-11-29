#build stage: compiles the TypeScript
FROM node:22-alpine AS build-stage
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . ./
RUN npm run build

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

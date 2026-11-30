# End-to-end tests

Playwright tests that drive the app in a phone-sized Chromium against the full docker compose stack, and check the files the backend produces with the backend's own `ffprobe`.

They cover:
- the editor and its controls on the demo video;
- the layout at several phone sizes and through a rotation;
- uploading, trimming and exporting, including the export's format (1080×1920 or 1080×1080, standard-range H.264, 15 seconds, with the original sound when it's turned on);
- the API's validation and rate limits.

## Running them

```sh
# from the repo root: start the stack
docker compose -f docker-compose-dev.yaml up --build -d

# then, from e2e/
npm ci
npx playwright install chromium   # or skip this and set E2E_CHANNEL=chrome to use an installed Chrome
npx playwright test
```

The test videos are made with the backend container's FFmpeg when the tests start (see `global-setup.ts`), so none are stored in the repo. They're written to `e2e/.clips`, which git ignores.

Every test sends its own made-up private address in `X-Forwarded-For`, so the per-visitor rate limits never block a run, and analytics requests are blocked so test visits don't reach Google Analytics.

## Settings

| Variable | Default | |
|---|---|---|
| `E2E_BASE_URL` | `http://localhost` | where the stack is served |
| `E2E_COMPOSE_FILE` | `docker-compose-dev.yaml` | the compose file for `docker compose exec` and `cp` |
| `E2E_CHANNEL` | Playwright's Chromium | `chrome` to use an installed Chrome |
| `DOCKER` | `docker` | path to the docker CLI, if it isn't on `PATH` |

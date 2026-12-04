# Mosaic

- Mosaic is a web app for creating social media friendly video edits.
- Mosaic is a port of the popular native app, [Cine-pic](https://apps.apple.com/us/app/cine-pic-photo-video-montage/id923762113).

[https://github.com/user-attachments/assets/e5b8cb93-94c7-41e8-8b78-3eb70b540e53](https://github.com/user-attachments/assets/b4eefe15-9676-4c4f-a6fa-08cd964e05bd
)

## Project Organization
Mosaic is Docker-based and the project is organized by container:
- `/mosaic-backend` (Express + FFmpeg)
- `/mosaic-frontend` (React + TypeScript)
- `/mosaic-proxy` (nginx reverse proxy)

## Application Logic Flow
Mosaic turns a short user-uploaded video into a square, social-media-friendly mosaic edit. The frontend owns the upload, edit, and save experience with React and Redux. The backend owns durable upload storage, FFmpeg processing, frame extraction, and final video rendering.

```mermaid
flowchart TD
    User[User selects a video] --> Validate[Frontend validates duration]
    Validate -->|15 seconds or less| Upload[POST /uploadvideo]
    Validate -->|longer| Trim[Choose 15 seconds] --> Upload

    Upload --> Proxy[nginx proxy]
    Proxy --> Backend[Express backend]
    Backend --> Store[Save upload.mov under assetID]
    Store --> Probe[ffprobe video metadata]
    Probe --> Crop[Crop to square]
    Crop --> Resize[Create mobile-friendly resized.mov]
    Resize --> Frames[Export preview images]
    Frames --> AssetID[Return assetID]

    AssetID --> PreloadVideo[Frontend preloads resized.mov]
    PreloadVideo --> PreloadFrames[Frontend preloads preview frames]
    PreloadFrames --> InitMosaic[Redux initializes mosaic timing and tile layout]
    InitMosaic --> Edit[Canvas preview: scrub frame and choose tile count]

    Edit --> RenderRequest[GET /render/mosaic with assetID, frame, tile count]
    RenderRequest --> RenderFFmpeg[Backend builds FFmpeg filter graph]
    RenderFFmpeg --> FinalMovie[Create mosaic mp4]
    FinalMovie --> DownloadBlob[Return rendered video blob]
    DownloadBlob --> Save[Frontend prompts user to save]

    Backend -.->|Socket IO progress| Progress[Upload/render progress prompt]
    RenderFFmpeg -.->|Socket IO progress| Progress
```

### Frontend Flow
The React app renders three main modes through navigation state: upload, edit, and save. Upload actions are handled by Redux async thunks that validate the selected file, send it to the backend, preload the optimized video, and preload the exported frame images. Once those assets are ready, the mosaic slice calculates tile timing, copy areas, draw areas, and animation events.

During editing, the scrubber chooses the background frame and the mosaic selector chooses the tile count. `MosaicTiles` uses a canvas animation preview so the user can see the selected mosaic layout before rendering.

### Backend Flow
The Express backend exposes two primary routes:
- `POST /uploadvideo` saves the upload, probes it with ffprobe, crops it square, creates a lightweight resized video, exports preview images, and returns an `assetID`.
- `GET /render/mosaic` accepts the `assetID`, selected scrubber frame, and tile count, then builds an FFmpeg filter graph to render the final mosaic `.mp4`.

FFmpeg progress is emitted over Socket.IO so the frontend prompt can show upload and render status.

FFmpeg work goes through one queue, so the server only runs as many uploads and renders at once as its memory allows. Others wait up to 25 seconds, then get a "server is busy" message. Uploads, renders and failure reports are also rate limited per visitor. The defaults suit most servers; these optional backend environment variables change them:
- `FFMPEG_MAX_JOBS`: uploads and renders processed at once (default: worked out from memory and cores, up to 4)
- `FFMPEG_THREADS`: threads per FFmpeg run (default 2)
- `FFMPEG_MAX_WAITING` and `FFMPEG_MAX_WAIT_MS`: how many requests may wait, and for how long (defaults 8 and 25000)
- `TRUST_PROXY_HOPS`: proxies in front of the backend that add to `X-Forwarded-For`, used to find each visitor's address (default 2: the load balancer and nginx)

Each upload records the visitor's country, looked up on the server in [DB-IP](https://db-ip.com)'s free country database (CC BY 4.0), so addresses aren't sent to any outside service. The backend image downloads the current month's database when it's built. If the download fails, the build carries on, uploads record no country, and the backend says so in its log at startup. `GEO_DB_PATH` points the backend at a different copy of the database.

Archived assets go to S3 when they're exported and before the hourly sweep deletes the local copy. Only files that are new or have changed since the last upload are sent.


## Running Locally
```
git clone https://github.com/patrick-s-young/mosaic.mobi.git
cd mosaic.mobi/mosaic-backend
npm install
cd ../mosaic-frontend
npm install
```



To build images and run containers, run `docker compose -f docker-compose-dev.yaml up` from the root directory. The admin page is at `http://localhost/admin` (user `admin`, password `local-admin` unless `ADMIN_PASSWORD` is set). Without an admin password the server turns the admin page off.

To update just the UI, run `npm run dev` from the `/mosaic-frontend` directory. Note: you will not be able to upload or render new videos.

To update the UI with upload and render enabled, run `docker compose -f docker-compose-frontend-dev.yaml up` from the root directory.

To run the containers on Docker Hub, run `docker compose up` from the root directory.

## Tests
- **Unit tests:** `npm test` in `mosaic-backend` and in `mosaic-frontend` (Vitest).
- **Lint:** `npm run lint` in `mosaic-frontend` (ESLint).
- **Type-check:** `npm run typecheck` in `mosaic-backend`. In `mosaic-frontend`, `npm run build` type-checks and then builds.
- **End-to-end tests:** Playwright tests against the running docker stack. See [e2e/README.md](e2e/README.md).

Every pull request runs all of these on GitHub (`.github/workflows/checks.yaml`).

The deploy workflow then checks the live site: the home page, a demo image, a demo export and the API. If the backend isn't healthy, or any of those checks fail, the deploy goes back to the version that was running before.

## Author

* **Patrick Young** - [Patrick Young](https://www.linkedin.com/in/patrick-s-young/)

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

import { mkdirSync } from 'node:fs';
import { CLIPS, compose, inBackend } from './helpers';

const BASE_URL = process.env.E2E_BASE_URL ?? 'http://localhost';

// Test videos are made with the backend's own ffmpeg, so none are kept in the
// repo. Each is a coloured test pattern, sometimes with a tone, so tests can
// tell from the output which part of the clip was used.
const CLIP_COMMANDS: Record<string, string> = {
  // 6 seconds with sound
  'sound6.mp4': '-f lavfi -i testsrc2=size=1280x720:rate=30:duration=6 -f lavfi -i sine=frequency=440:duration=6 -c:v libx264 -pix_fmt yuv420p -c:a aac -shortest',
  // 40 seconds: red for the first 20, blue for the rest, so a trim shows which part was kept
  'long40.mp4': "-f lavfi -i color=c=red:size=640x360:rate=30:duration=20 -f lavfi -i color=c=blue:size=640x360:rate=30:duration=20 -filter_complex '[0:v][1:v]concat=n=2:v=1[v]' -map '[v]' -c:v libx264 -pix_fmt yuv420p",
  // shorter than the 2-second minimum
  'short1.mp4': '-f lavfi -i testsrc2=size=640x360:rate=30:duration=1.5 -c:v libx264 -pix_fmt yuv420p'
};

const waitForStack = async () => {
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    try {
      const [page, demo] = await Promise.all([fetch(BASE_URL), fetch(`${BASE_URL}/uploads/330055/img001.jpg`)]);
      if (page.ok && demo.ok) return;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error(`the stack at ${BASE_URL} didn't come up; start it with docker compose -f docker-compose-dev.yaml up --build -d`);
};

export default async function globalSetup () {
  await waitForStack();
  mkdirSync(CLIPS, { recursive: true });
  inBackend('mkdir -p /tmp/e2e-clips');
  for (const [name, args] of Object.entries(CLIP_COMMANDS)) {
    inBackend(`ffmpeg -v error -y ${args} /tmp/e2e-clips/${name}`);
    compose(['cp', `backend:/tmp/e2e-clips/${name}`, `${CLIPS}/${name}`]);
  }
}

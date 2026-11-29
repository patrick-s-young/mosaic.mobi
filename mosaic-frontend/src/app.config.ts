import isMobile from 'is-mobile';

const isMobileDevice = isMobile({ tablet: true });

// pixel width the preview is drawn at. It's fixed when the page loads, and CSS
// scales the canvas to whatever space the layout gives it (see layout.ts), so
// rotating the phone doesn't have to rebuild the tile animation. Capped so a
// page opened sideways doesn't draw an oversized canvas.
const CANVAS_WIDTH = isMobileDevice
  ? Math.min(430, window.innerWidth, window.innerHeight)
  : 414;

const MAX_VIDEO_UPLOAD_DURATION = 15;
// each tile plays a two-second clip, so anything shorter can't fill one
const MIN_VIDEO_UPLOAD_DURATION = 2;
// matches client_max_body_size in mosaic-proxy, less room for the form encoding
const MAX_VIDEO_UPLOAD_MB = 30;
const MAX_VIDEO_UPLOAD_BYTES = MAX_VIDEO_UPLOAD_MB * 1024 * 1024 - 1024;
const SCRUBBER_FRAMES_MAX = 20
const DEFAULT_VIDEO_NUM_TILES = 4;

// height multiplier applied to the (square) canvas width for each aspect ratio
const ASPECT_HEIGHT_MULTIPLIER: { [key: string]: number } = { '1x1': 1, '9x16': 16 / 9 };
const getAspectHeight = (width: number, aspectRatio: string): number => {
  if (aspectRatio !== '9x16') {
    return Math.round(width * (ASPECT_HEIGHT_MULTIPLIER[aspectRatio] ?? 1));
  }
  // The 9:16 preview source is an H.264 video drawn to a <canvas>. iOS/WebKit
  // only reliably renders drawImage(video) when the video's dimensions are
  // multiples of 16 (the H.264 macroblock size); a 320x568 preview (568 is not
  // a multiple of 16) drew blank on iOS while the 320x320 1:1 preview worked.
  // Round the height to the nearest multiple of 16 so the preview video and the
  // canvas copy region stay macroblock-aligned (e.g. 320 -> 576).
  const raw = width * (ASPECT_HEIGHT_MULTIPLIER['9x16']);
  return 16 * Math.round(raw / 16);
};

type ScreenSize = { width: number, height: number };

// the upload and export sheets cover the app's whole screen and slide in from below
const getPopOverProps = ({ width, height }: ScreenSize) => ({
  width: `${width}px`,
  height: `${height}px`,
  showTop: `0px`,
  hideTop: `${height}px`
});

const getSlideInOutProps = ({ height }: ScreenSize) => ({
  enter: `${Math.round(0.2 * height)}px`,
  exit: `${height}px`
});


const defaultVideoConfig = {
  assetID: '330055' as string,
  uploadDuration: 4.5 as number,
  numTiles: 4
}

// the demo's frame at the slider's starting position, so the poster and the
// editor line up. Also referenced by index.html.
const POSTER_URL = `/uploads/${defaultVideoConfig.assetID}/img011_9x16.jpg`;

const mosaicTileConfig = {
  ANIMATION_CYCLE_DURATION: 15000,
  FADE_DURATION: 500,
  FULL_OPACTIY_DURATION: 1000
}

export {
  CANVAS_WIDTH,
  isMobileDevice,
  MAX_VIDEO_UPLOAD_DURATION,
  MIN_VIDEO_UPLOAD_DURATION,
  MAX_VIDEO_UPLOAD_MB,
  MAX_VIDEO_UPLOAD_BYTES,
  SCRUBBER_FRAMES_MAX,
  DEFAULT_VIDEO_NUM_TILES,
  defaultVideoConfig,
  POSTER_URL,
  getPopOverProps,
  getSlideInOutProps,
  mosaicTileConfig,
  getAspectHeight
};

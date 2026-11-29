import { useEffect, useState } from 'react';
import { isMobileDevice } from '@/app.config';

// Sizes for the editor, worked out from the space available. On a phone that's
// the visible viewport, which changes when the phone rotates or the browser's
// toolbars show and hide, so the layout follows it. On desktop the app sits in
// a phone mockup with a fixed screen.

// height the editing controls need below a 1:1 preview: slider, tile buttons
// and navigation, with their spacing
export const CONTROLS_HEIGHT = 196;
// the smallest the 1:1 preview gets on very short screens
const MIN_SQUARE = 200;
// in landscape the controls sit beside the preview, in a panel at least this wide
export const SIDE_PANEL_MIN_WIDTH = 340;
// the controls never stretch wider than this
export const CONTROLS_MAX_WIDTH = 430;
const DESKTOP_SCREEN = { width: 414, height: 716 };

export interface Layout {
  // the app's whole screen
  width: number
  height: number
  // phone held sideways: preview and controls side by side
  landscape: boolean
  // side of the 1:1 preview
  square: number
  // the 9:16 preview, which fills the screen when the phone is upright
  tall: { width: number, height: number }
  // width available to the controls
  controlsWidth: number
}

export const getLayout = (viewportWidth: number, viewportHeight: number): Layout => {
  if (!isMobileDevice) {
    const { width, height } = DESKTOP_SCREEN;
    return { width, height, landscape: false, square: width, tall: { width, height }, controlsWidth: width };
  }
  const width = viewportWidth;
  const height = viewportHeight;
  const landscape = width > height;
  if (landscape) {
    const square = Math.max(MIN_SQUARE, Math.min(height, width - SIDE_PANEL_MIN_WIDTH));
    const tall = { width: Math.round((height * 9) / 16), height };
    return { width, height, landscape, square, tall, controlsWidth: Math.min(CONTROLS_MAX_WIDTH, width - Math.max(square, tall.width)) };
  }
  const square = Math.max(MIN_SQUARE, Math.min(width, height - CONTROLS_HEIGHT));
  return { width, height, landscape, square, tall: { width, height }, controlsWidth: Math.min(CONTROLS_MAX_WIDTH, width) };
};

const viewport = () => ({ width: window.innerWidth, height: window.innerHeight });

// re-renders with a new layout whenever the viewport changes size, at most once
// a frame. Rotation fires resize too.
export const useLayout = (): Layout => {
  const [size, setSize] = useState(viewport);

  useEffect(() => {
    if (!isMobileDevice) return;
    let frame = 0;
    const onResize = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const next = viewport();
        setSize((current) => (current.width === next.width && current.height === next.height ? current : next));
      });
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, []);

  return getLayout(size.width, size.height);
};

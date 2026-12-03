import { useEffect, useRef, useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { setMosaicPhase } from '@components/MosaicTiles';
import MosaicTile from '@components/MosaicTiles/MosaicTile';
import { drawGridLines } from '@components/MosaicTiles/helpers/drawGridLines';
import { holdSoundPreview, markCycleStart, pauseSoundPreview, releaseSoundPreview } from '@components/SoundToggle/soundPreview';
import { mosaicTileConfig } from '@/app.config';
// enums
import { MosaicPhaseEnum } from '@enums/MosaicPhaseEnum';
import { NavPhaseEnum } from '@enums/NavPhaseEnum';
// interfaces
import { MosaicState } from '@interfaces/MosaicState';
import { AppState } from '@interfaces/AppState';
import { ScrubberState } from '@interfaces/ScrubberState';
import { NavState } from '@interfaces/NavState';
// types
import type { UploadState, RootState } from '@typescript/types';
import '@components/MosaicTiles/mosaicTiles.scss';


const MosaicTiles: React.FC = () => {
  const dispatch = useDispatch();
  const animationFrameIdRef = useRef<number>(0);
  const readyTimerRef = useRef<ReturnType<typeof setTimeout>>();
  const canvasRef = useRef() as React.MutableRefObject<HTMLCanvasElement>;
  const { videoURL, videoURL9x16 } = useSelector<RootState, UploadState>((state) => state.upload );
  const { aspectRatio } = useSelector<RootState, AppState>((state) => state.app);
  const { isScrubbing } = useSelector<RootState, ScrubberState>((state) => state.scrubber);
  const { navPhase } = useSelector<RootState, NavState>((state) => state.nav);
  const [isTabHidden, setIsTabHidden] = useState(document.hidden);
  // the preview can't be seen behind a sheet or in a hidden tab, so it holds
  // still there, leaving the phone's decoders and battery for what is on screen
  const isHeld = isTabHidden || navPhase !== NavPhaseEnum.EDIT;
  const isHeldRef = useRef(isHeld);
  // the running animation's frame callback, kept so a held preview can go on
  const stepRef = useRef<FrameRequestCallback>();
  // set on release, so the next frame doesn't count the held time
  const skipGapRef = useRef(false);
  // the tiles became ready while the preview was held
  const startOnReleaseRef = useRef(false);
  const {
    mosaicPhase,
    inPoints,
    copyVideoFromArea,
    tileAnimEvents,
    drawToCanvasArea,
    canvasWidth,
    canvasHeight,
    numTiles } = useSelector<RootState, MosaicState>((state) => state.mosaic as MosaicState);
  const mosaicTilesRef = useRef<Array<MosaicTile>>([]);
  const activeVideoURL = aspectRatio === '9x16' ? videoURL9x16 : videoURL;
  const canvasClassName = canvasWidth
    ? `mosaicTiles-canvas ${aspectRatio === '9x16' ? 'mosaicTiles-canvas--9x16' : ''}`
    : '';



  useEffect(() => {
    switch(mosaicPhase) {
      case MosaicPhaseEnum.CANCEL_ANIMATION:
        cancelAnimation();
        break;
      case MosaicPhaseEnum.NUMTILES_UPDATED:
        cancelAnimation();
        dispatch(setMosaicPhase({ mosaicPhase: MosaicPhaseEnum.ANIMATION_STOPPED}));
        break;
      case MosaicPhaseEnum.ANIMATION_STOPPED: {
        const newMosaicTiles: Array<MosaicTile> = [];
        for (let tileIndex = 0; tileIndex < numTiles; tileIndex++) {
          const newMosaicTile = new MosaicTile({
            videoSrc: activeVideoURL,
            context: canvasRef.current.getContext('2d') as CanvasRenderingContext2D,
            inPoint: inPoints[numTiles][tileIndex],
            copyVideoFromArea: copyVideoFromArea[numTiles], 
            drawToCanvasArea: drawToCanvasArea[numTiles][tileIndex],
            tileAnimEvents: tileAnimEvents[numTiles][tileIndex]
          });
          newMosaicTiles.push(newMosaicTile);
        }
        mosaicTilesRef.current = [...newMosaicTiles];
        drawGrid();
        dispatch(setMosaicPhase({ mosaicPhase: MosaicPhaseEnum.TILES_UPDATED }));
        break;
      }
      case MosaicPhaseEnum.TILES_UPDATED:
        waitUntilAnimationIsReady();
        break;
      case MosaicPhaseEnum.ANIMATION_READY:
        startAnimation();
        dispatch(setMosaicPhase({ mosaicPhase: MosaicPhaseEnum.ANIMATION_STARTED }));
        break;
    }
  }, [mosaicPhase]);

  useEffect(() => {
    const onVisibilityChange = () => setIsTabHidden(document.hidden);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

  useEffect(() => {
    if (isHeldRef.current === isHeld) return;
    isHeldRef.current = isHeld;
    if (isHeld) holdPreview();
    else releasePreview();
  // runs only when the hold changes; the animation itself is kept in refs
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHeld]);

  const holdPreview = () => {
    cancelAnimationFrame(animationFrameIdRef.current);
    mosaicTilesRef.current.forEach(tile => tile.pause());
    holdSoundPreview();
  }

  const releasePreview = () => {
    releaseSoundPreview();
    if (startOnReleaseRef.current) {
      startOnReleaseRef.current = false;
      startAnimation();
    } else if (stepRef.current) {
      mosaicTilesRef.current.forEach(tile => tile.resume());
      skipGapRef.current = true;
      animationFrameIdRef.current = requestAnimationFrame(stepRef.current);
    }
  }

  const cancelAnimation = () => {
    clearTimeout(readyTimerRef.current);
    cancelAnimationFrame(animationFrameIdRef.current);
    stepRef.current = undefined;
    startOnReleaseRef.current = false;
    pauseSoundPreview();
    mosaicTilesRef.current.forEach(tile => tile.clearAnimation());
  }
  
  // only one wait can run at a time: a second one would start a second
  // animation loop, and animationFrameIdRef only tracks the latest
  function waitUntilAnimationIsReady() {
    clearTimeout(readyTimerRef.current);
    if (mosaicTilesRef.current.every(tile => tile.isReady()) !== true) {
      readyTimerRef.current = setTimeout(() => {
        waitUntilAnimationIsReady();
      }, 250);
      return;
    }
    dispatch(setMosaicPhase({ mosaicPhase: MosaicPhaseEnum.ANIMATION_READY }));
  }

  // draws the white separator grid on top of the tiles. Redrawn every frame
  // because each tile clears/redraws its own region (which would otherwise
  // erase the lines at the shared tile borders).
  function drawGrid () {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    drawGridLines(ctx, canvasWidth, canvasHeight, numTiles);
  }

  function startAnimation () {
    cancelAnimationFrame(animationFrameIdRef.current);
    if (isHeldRef.current) {
      startOnReleaseRef.current = true;
      return;
    }
    const beginTimeStamp = performance.now();
    mosaicTilesRef.current.forEach(tile => tile.initAnimation(beginTimeStamp));
    markCycleStart();

    // The loop stops while the preview is held, and the browser also stops
    // requestAnimationFrame on its own at times (system sleep, some window
    // switches). On return the timestamp jumps far ahead, which would snap
    // every tile across its fade boundaries and look disjointed. We absorb the
    // gap into an offset (any gap after a hold, and any gap longer than a real
    // frame interval), so the tiles always see a smooth, continuous clock.
    let cycleBeganAt = beginTimeStamp;
    let lastTimeStamp = beginTimeStamp;
    let pausedOffset = 0;
    const SUSPEND_GAP_MS = 250; // longer than any legitimate frame interval

    function step(timeStamp: DOMHighResTimeStamp) {
      const delta = timeStamp - lastTimeStamp;
      if (delta > SUSPEND_GAP_MS || skipGapRef.current) pausedOffset += delta;
      skipGapRef.current = false;
      lastTimeStamp = timeStamp;
      const clock = timeStamp - pausedOffset;
      if (clock - cycleBeganAt > mosaicTileConfig.ANIMATION_CYCLE_DURATION) {
        cycleBeganAt = clock;
        markCycleStart();
      }
      mosaicTilesRef.current.forEach((tile) => {
        tile.animationFrameUpdate(clock)
      });
      drawGrid();
      animationFrameIdRef.current = requestAnimationFrame(step);
    }

    stepRef.current = step;
    animationFrameIdRef.current = requestAnimationFrame(step);
  }



  return (
    <canvas
      className={canvasClassName}
      ref={canvasRef}
      role='img'
      aria-label={`Preview of your ${numTiles}-tile mosaic`}
      width={canvasWidth}
      height={canvasHeight}
      style={{ opacity: isScrubbing ? 0.25 : 1, transition: 'opacity 0.15s ease' }}
    />
  );
}

export default MosaicTiles;
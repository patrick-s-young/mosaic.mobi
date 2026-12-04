import { initAnalytics, logEvent, AnalyticsEvent } from '@analytics/analytics';
import { useEffect, useRef, useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import {
  AppHint,
  AspectRatioToggle,
  AssignDisplay,
  InAppPrompt,
  MosaicSelector,
  MosaicTiles,
  Navigation,
  RenderMosaic,
  Scrubber,
  ScrubberSlider,
  SoundToggle,
  UploadVideo
} from '@/components';
// slices
import { setScrubberCanvasWidth } from '@/components/Scrubber/scrubber.slice';
import { setCanvasWidth, setUiVisible } from './app.slice';
import { CANVAS_WIDTH, isMobileDevice, POSTER_URL } from './app.config';
import { useLayout } from './layout';
import { inAppBrowserName } from './inAppBrowser';
// interfaces
import { AppState } from '@interfaces/AppState';
import { NavState } from '@interfaces/NavState';
import { MosaicState } from '@interfaces/MosaicState';
// types
import type { RootState } from '@typescript/types';
// enums
import { NavPhaseEnum, MosaicPhaseEnum, AppPhaseEnum } from '@typescript/enums';
import './app.css';


const App: React.FC = () => {
  const dispatch = useDispatch();
  const { navPhase } = useSelector<RootState, NavState>((state) => state.nav);
  const { mosaicPhase } = useSelector<RootState, MosaicState>((state) => state.mosaic as MosaicState);
  const { appPhase, aspectRatio, uiVisible } = useSelector<RootState, AppState>((state) => state.app);
  const [inAppBrowser] = useState(() => inAppBrowserName(window.navigator.userAgent));
  const isInAppBrowser = inAppBrowser !== null;
  const is9x16 = aspectRatio === '9x16';
  const isWaitingForFirstVideo = mosaicPhase === MosaicPhaseEnum.WAITING_FOR_VIDEO;
  const layout = useLayout();
  // upright 9:16 fills the screen and the controls sit over the video, so they
  // can be hidden. In landscape they sit beside it instead.
  const isOverlay = is9x16 && !layout.landscape;
  const controlsHidden = isOverlay && !uiVisible;
  const previewSize = is9x16 ? layout.tall : { width: layout.square, height: layout.square };
  // in landscape the controls take the rest of the row (CSS flex), upright 1:1
  // gives them the height under the preview
  const controlsStyle = layout.landscape || isOverlay ? undefined : { height: layout.height - layout.square };


  useEffect(() => {
    const canvasWidth: number = CANVAS_WIDTH;
    dispatch(setCanvasWidth({ canvasWidth }));
    dispatch(setScrubberCanvasWidth({ canvasWidth }));
    initAnalytics();
    logEvent(AnalyticsEvent.APP_OPEN, {
      device: isMobileDevice ? 'mobile' : 'desktop',
      default_aspect_ratio: aspectRatio,
      in_app_browser: inAppBrowser ?? 'none'
    });
  }, []);

  // hidden controls can't be reached by keyboard or screen reader either
  const controlsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    controlsRef.current?.toggleAttribute('inert', controlsHidden);
  }, [controlsHidden]);

  const setControlsVisible = (visible: boolean, method: 'tap' | 'button') => {
    dispatch(setUiVisible({ uiVisible: visible }));
    logEvent(AnalyticsEvent.TOGGLE_CONTROLS, { visible, method });
  };

  return (
    <div>
        <AssignDisplay>
          { isInAppBrowser && <InAppPrompt appName={inAppBrowser} isAndroid={/Android/.test(window.navigator.userAgent)} /> }
          { !isInAppBrowser &&
          <div
            className={[
              'app_stage',
              is9x16 ? 'app_stage--9x16' : '',
              isOverlay ? 'app_stage--overlay' : '',
              layout.landscape ? 'app_stage--landscape' : '',
              isMobileDevice ? 'app_stage--device' : ''
            ].join(' ').trim()}
            // a phone's stage is sized in CSS viewport units rather than pixels:
            // just after a rotation, a stage still at the old width would
            // overflow, and mobile browsers then widen the viewport to fit it
            style={isMobileDevice ? undefined : { width: layout.width, height: layout.height }}
          >
            <RenderMosaic
                displaySize={layout}
                isActive={navPhase === NavPhaseEnum.DOWNLOAD}
            />
            <UploadVideo
                displaySize={layout}
                isActive={navPhase === NavPhaseEnum.UPLOAD}
            />
            { navPhase === NavPhaseEnum.EDIT && <AspectRatioToggle /> }
            <SoundToggle isVisible={navPhase === NavPhaseEnum.EDIT} />
            <AppHint />
            <div
              className={`video_area ${is9x16 ? 'video_area--9x16' : 'video_area--1x1'}`}
              style={{
                ...(isOverlay ? undefined : previewSize),
                ...(isWaitingForFirstVideo ? { backgroundImage: `url(${POSTER_URL})` } : undefined)
              }}
              onClick={isOverlay ? () => setControlsVisible(!uiVisible, 'tap') : undefined}
            >
              { isWaitingForFirstVideo
                ? <div className='video_area__spinner' role='status' aria-label='Loading' />
                : <>
                    <Scrubber />
                    <MosaicTiles />
                  </>
              }
            </div>
            { controlsHidden && navPhase === NavPhaseEnum.EDIT &&
              <button
                className='controlsToggle controlsToggle--show'
                onClick={() => setControlsVisible(true, 'button')}
              >
                <svg width='16' height='16' viewBox='0 0 24 24' fill='none' aria-hidden='true'>
                  <path d='M6 15l6-6 6 6' stroke='currentColor' strokeWidth='2.5' strokeLinecap='round' strokeLinejoin='round' />
                </svg>
                Show controls
              </button>
            }
            <div
              className={[
                'app_ui_container',
                is9x16 ? 'app_ui_container--9x16' : '',
                controlsHidden ? 'app_ui_container--hidden' : '',
                isWaitingForFirstVideo ? 'app_ui_container--waiting' : ''
              ].join(' ').trim()}
              style={controlsStyle}
              ref={controlsRef}
            >
              { isOverlay &&
                <button
                  className='controlsToggle controlsToggle--hide'
                  onClick={() => setControlsVisible(false, 'button')}
                  aria-label='Hide controls'
                  title='Hide controls'
                >
                  <svg width='18' height='18' viewBox='0 0 24 24' fill='none' aria-hidden='true'>
                    <path d='M6 9l6 6 6-6' stroke='currentColor' strokeWidth='2.5' strokeLinecap='round' strokeLinejoin='round' />
                  </svg>
                </button>
              }
              <ScrubberSlider width={layout.controlsWidth} />
              <MosaicSelector width={layout.controlsWidth} />
              <Navigation
                width={layout.controlsWidth}
                height={52}
                pauseInput={appPhase === AppPhaseEnum.INIT_SESSION || appPhase === AppPhaseEnum.LOADING}
              />
            </div>
          </div>
          }
        </AssignDisplay>
    </div>
  );
}

export default App;


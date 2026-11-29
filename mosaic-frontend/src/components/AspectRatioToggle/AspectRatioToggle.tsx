import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { logEvent, AnalyticsEvent } from '@analytics/analytics';
import { setAspectRatio, setHint } from '@/app.slice';
import { loadAspectAssets, loadRemainingFrames, reportFailure } from '@api/index';
import { setAspectFormatting } from '@components/MosaicTiles';
import { AppState } from '@interfaces/AppState';
import { AppPhaseEnum } from '@typescript/enums';
import type { AppDispatch, RootState, UploadState, AspectRatio } from '@typescript/types';
import './aspectRatioToggle.scss';

// Toggles the editor between 1:1 and 9:16. The other format is fetched the first
// time it's needed; the toggle waits for it, then recomputes tile geometry and
// restarts the preview animation.
const AspectRatioToggle: React.FC = () => {
  const dispatch = useDispatch<AppDispatch>();
  const [isSwitching, setIsSwitching] = useState(false);
  const { aspectRatio, canvasWidth, appPhase } = useSelector<RootState, AppState>((state) => state.app);
  const { resizedWidth, assetID } = useSelector<RootState, UploadState>((state) => state.upload);
  const isLoading = appPhase === AppPhaseEnum.LOADING;

  const onSelect = async (nextAspectRatio: AspectRatio) => {
    if (isLoading || isSwitching || nextAspectRatio === aspectRatio) return;
    setIsSwitching(true);
    const result = await dispatch(loadAspectAssets({ assetID, aspectRatio: nextAspectRatio }));
    setIsSwitching(false);
    if (loadAspectAssets.rejected.match(result)) {
      dispatch(setHint({ hint: 'formatFailed' }));
      reportFailure(result.payload ?? { stage: 'preload', reason: 'download_failed' }, assetID);
      return;
    }
    dispatch(loadRemainingFrames({ assetID, aspectRatio: nextAspectRatio }));
    dispatch(setAspectRatio({ aspectRatio: nextAspectRatio }));
    dispatch(setAspectFormatting({ videoWidth: resizedWidth, canvasWidth, aspectRatio: nextAspectRatio }));
    logEvent(AnalyticsEvent.SELECT_ASPECT_RATIO, { aspect_ratio: nextAspectRatio });
  };

  // both formats are shown, with the current one selected
  return (
    <div className='aspectRatioToggle' role='radiogroup' aria-label='Video format'>
      {FORMATS.map(({ value, label, name, shape }) => (
        <button
          key={value}
          className={`aspectRatioToggle__option ${value === aspectRatio ? 'aspectRatioToggle__option--selected' : ''}`}
          role='radio'
          aria-checked={value === aspectRatio}
          aria-label={`${label} ${name}`}
          title={`${label} ${name}`}
          disabled={isLoading || (isSwitching && value !== aspectRatio)}
          onClick={() => onSelect(value)}
        >
          <svg width='16' height='16' viewBox='0 0 28 28' fill='none' aria-hidden='true'>
            {shape}
          </svg>
          <span className='aspectRatioToggle__label' aria-hidden='true'>{label}</span>
        </button>
      ))}
    </div>
  );
}

const FORMATS: { value: AspectRatio, label: string, name: string, shape: React.ReactNode }[] = [
  { value: '1x1', label: '1:1', name: 'square', shape: <rect x='4' y='4' width='20' height='20' rx='1.5' stroke='currentColor' strokeWidth='2.5' /> },
  { value: '9x16', label: '9:16', name: 'tall', shape: <rect x='8' y='2' width='12' height='24' rx='1.5' stroke='currentColor' strokeWidth='2.5' /> }
];

export default AspectRatioToggle;

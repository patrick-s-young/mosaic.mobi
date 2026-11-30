import { describe, expect, it } from 'vitest';
import { getRenderProgress, getUploadProgress } from '@components/FileIOPrompt/fileIOPrompt.progress';

const noFrames = { actionName: null, currentFrame: 0, totalFrames: 0 };

describe('getUploadProgress', () => {
  it('fills the first 60% while sending', () => {
    expect(getUploadProgress({ stage: 'sending', fraction: 0 }, noFrames)).toEqual({ label: 'Uploading your video', percent: 0 });
    expect(getUploadProgress({ stage: 'sending', fraction: 1 }, noFrames).percent).toBe(60);
  });

  it('moves through cropping, resizing and exporting in order', () => {
    const at = (actionName: string, currentFrame: number) =>
      getUploadProgress({ stage: 'processing', fraction: 0 }, { actionName, currentFrame, totalFrames: 100 }).percent;
    const steps = [at('Cropping', 0), at('Cropping', 100), at('Resizing', 100), at('Exporting', 100)];
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
    expect(steps[0]).toBe(60);
    expect(steps[3]).toBe(92);
    expect(getUploadProgress({ stage: 'processing', fraction: 0 }, noFrames).label).toBe('Preparing your video');
  });

  it('never runs past the end of a step when ffmpeg reports extra frames', () => {
    const over = getUploadProgress({ stage: 'processing', fraction: 0 }, { actionName: 'Cropping', currentFrame: 500, totalFrames: 100 });
    const end = getUploadProgress({ stage: 'processing', fraction: 0 }, { actionName: 'Cropping', currentFrame: 100, totalFrames: 100 });
    expect(over.percent).toBe(end.percent);
  });

  it('finishes at 100% while the preview loads', () => {
    expect(getUploadProgress({ stage: 'loading', fraction: 1 }, noFrames)).toEqual({ label: 'Loading your preview', percent: 100 });
  });
});

describe('getRenderProgress', () => {
  it('uses 0 to 90% for rendering frames and the rest for the download', () => {
    expect(getRenderProgress({ actionName: 'Rendering', currentFrame: 375, totalFrames: 375 }, 0)).toEqual({ label: 'Creating your video', percent: 90 });
    expect(getRenderProgress(noFrames, 0.5)).toEqual({ label: 'Finishing your video', percent: 95 });
  });

  it('ignores progress from other ffmpeg steps', () => {
    expect(getRenderProgress({ actionName: 'Cropping', currentFrame: 50, totalFrames: 100 }, 0).percent).toBe(0);
  });
});

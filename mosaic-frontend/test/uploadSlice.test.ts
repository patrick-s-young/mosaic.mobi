import { describe, expect, it } from 'vitest';
import reducer, { confirmTrim } from '@components/UploadVideo/upload.slice';
import { preUploadValidation, uploadUserVideo } from '@api/index';
import { UploadPhaseEnum } from '@enums/UploadPhaseEnum';
import { getAspectHeight, MAX_VIDEO_UPLOAD_DURATION } from '@/app.config';

const file = new File(['x'], 'clip.mp4', { type: 'video/mp4' });
const initial = reducer(undefined, { type: '@@init' });
const validated = (seconds: number) =>
  reducer(initial, preUploadValidation.fulfilled({ uploadDuration: seconds, selectedFile: file }, 'request', file));

describe('upload slice', () => {
  it('sends a short video straight away', () => {
    const state = validated(9);
    expect(state.uploadPhase).toBe(UploadPhaseEnum.VIDEO_SUBMITED);
    expect(state.uploadDuration).toBe(9);
    expect(state.uploadProgress).toEqual({ stage: 'sending', fraction: 0 });
  });

  it('opens the trim screen for a video over 15 seconds', () => {
    const state = validated(40);
    expect(state.uploadPhase).toBe(UploadPhaseEnum.TRIMMING);
    expect(state.originalDuration).toBe(40);
    expect(state.trimStart).toBe(0);
  });

  it('sends the chosen 15 seconds after trimming', () => {
    const state = reducer(validated(40), confirmTrim({ trimStart: 12.5 }));
    expect(state.trimStart).toBe(12.5);
    expect(state.uploadDuration).toBe(MAX_VIDEO_UPLOAD_DURATION);
    expect(state.uploadPhase).toBe(UploadPhaseEnum.VIDEO_SUBMITED);
  });

  it('goes back to the upload prompt, not an error, when the upload is cancelled', () => {
    const aborted = uploadUserVideo.rejected(null, 'request', { file, trimStart: 0 }, undefined);
    (aborted.meta as { aborted: boolean }).aborted = true;
    const state = reducer(validated(9), aborted);
    expect(state.uploadPhase).toBe(UploadPhaseEnum.PROMPT);
    expect(state.failure).toBeUndefined();
  });

  it('keeps the server\'s reason when an upload fails', () => {
    const rejected = uploadUserVideo.rejected(null, 'request', { file, trimStart: 0 }, { stage: 'upload', reason: 'rate_limited', status: 429 });
    const state = reducer(validated(9), rejected);
    expect(state.uploadPhase).toBe(UploadPhaseEnum.UPLOAD_FAILED);
    expect(state.failure).toMatchObject({ reason: 'rate_limited' });
  });
});

describe('getAspectHeight', () => {
  it('keeps 1:1 square', () => {
    expect(getAspectHeight(390, '1x1')).toBe(390);
  });

  // iOS only draws a video to a canvas reliably when its height is a multiple of 16
  it.each([320, 360, 375, 390, 414, 430])('rounds the 9:16 height for width %i to a multiple of 16', (width) => {
    const height = getAspectHeight(width, '9x16');
    expect(height % 16).toBe(0);
    expect(Math.abs(height - (width * 16) / 9)).toBeLessThanOrEqual(8);
  });
});

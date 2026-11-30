import { describe, expect, it } from 'vitest';
import { failureReasonForStatus } from '@api/reportFailure';
import { failureMessage } from '@components/FileIOPrompt/fileIOPrompt.config';
import type { FailureReason } from '@typescript/types';

describe('failureReasonForStatus', () => {
  // nginx and the load balancer answer without the backend's JSON reason
  it.each([
    [413, 'too_large'],
    [429, 'rate_limited'],
    [503, 'busy'],
    [504, 'timeout'],
    [500, 'server_error'],
    [502, 'server_error']
  ])('maps %i to %s', (status, reason) => {
    expect(failureReasonForStatus(status)).toBe(reason);
  });
});

describe('failureMessage', () => {
  const message = (reason: FailureReason) => failureMessage({ stage: 'upload', reason });

  it('explains the common failures in plain words', () => {
    expect(message('too_large')).toMatch(/too large/);
    expect(message('too_short')).toMatch(/too short/);
    expect(message('network')).toMatch(/connection/);
    expect(message('asset_expired')).toMatch(/expired/);
    expect(message('rate_limited')).toMatch(/wait a few minutes/);
  });

  it('tells people the server is busy rather than that something broke', () => {
    for (const reason of ['busy', 'timeout', 'ffmpeg_killed'] as FailureReason[]) {
      expect(message(reason)).toMatch(/busy/);
    }
  });

  it('falls back to a general message', () => {
    expect(failureMessage(undefined)).toBe('Something went wrong. Please try again.');
    expect(message('server_error')).toBe('Something went wrong. Please try again.');
  });
});

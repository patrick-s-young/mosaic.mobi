import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import failureLog from '../lib/MosaicServices/FailureLogService/FailureLogService';
import RateLimiter from '../lib/MosaicServices/RateLimiter/RateLimiter';

// a spy rather than vi.mock, which can miss on Windows when the drive letter's case differs
const respond = vi.spyOn(failureLog, 'respond')
  .mockImplementation((req: any, res: any, failure: any) => res.status(failure.status).json({ reason: failure.reason }));

const fakeResponse = () => {
  const res: any = { statusCode: 200, headers: {} as Record<string, string>, body: undefined };
  res.status = (code: number) => { res.statusCode = code; return res; };
  res.json = (body: unknown) => { res.body = body; return res; };
  res.setHeader = (name: string, value: string) => { res.headers[name] = value; };
  return res;
};

// sends one request from an address and reports whether it got through
const hit = (middleware: any, ip: string) => {
  const res = fakeResponse();
  let passed = false;
  middleware({ ip }, res, () => { passed = true; });
  return { passed, res };
};

beforeEach(() => {
  respond.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('RateLimiter', () => {
  it('lets the allowed number through, then answers 429 with Retry-After', () => {
    const limit = new RateLimiter('upload', 3, 60_000).middleware();
    expect([1, 2, 3].map(() => hit(limit, '1.1.1.1').passed)).toEqual([true, true, true]);
    const blocked = hit(limit, '1.1.1.1');
    expect(blocked.passed).toBe(false);
    expect(blocked.res.statusCode).toBe(429);
    expect(blocked.res.body.reason).toBe('rate_limited');
    expect(Number(blocked.res.headers['Retry-After'])).toBeGreaterThan(0);
  });

  it('counts each address separately', () => {
    const limit = new RateLimiter('upload', 1, 60_000).middleware();
    expect(hit(limit, '1.1.1.1').passed).toBe(true);
    expect(hit(limit, '1.1.1.1').passed).toBe(false);
    expect(hit(limit, '2.2.2.2').passed).toBe(true);
  });

  it('starts counting again when the window ends', () => {
    vi.useFakeTimers();
    const limit = new RateLimiter('render', 1, 60_000).middleware();
    expect(hit(limit, '1.1.1.1').passed).toBe(true);
    expect(hit(limit, '1.1.1.1').passed).toBe(false);
    vi.advanceTimersByTime(60_001);
    expect(hit(limit, '1.1.1.1').passed).toBe(true);
  });

  it('logs a rejection once per window, so a flood cannot fill the failure log', () => {
    const limit = new RateLimiter('render', 1, 60_000).middleware();
    hit(limit, '1.1.1.1');
    for (let i = 0; i < 5; i++) hit(limit, '1.1.1.1');
    expect(respond).toHaveBeenCalledTimes(1);
    expect(respond.mock.calls[0][2]).toMatchObject({ stage: 'render', reason: 'rate_limited', status: 429 });
  });

  it('never logs rejections from the failure endpoint itself', () => {
    const limit = new RateLimiter(null, 1, 60_000).middleware();
    hit(limit, '1.1.1.1');
    const blocked = hit(limit, '1.1.1.1');
    expect(blocked.res.statusCode).toBe(429);
    expect(respond).not.toHaveBeenCalled();
  });
});

import { EventEmitter } from 'events';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { JobQueue, isClosed } from '../lib/MosaicServices/JobQueue/JobQueue';

// just enough of an express Response for the queue: a close event and a socket
const fakeResponse = () => {
  const res: any = new EventEmitter();
  res.writableEnded = false;
  res.socket = { destroyed: false };
  return res;
};
const hangUp = (res: any) => {
  res.socket.destroyed = true;
  res.emit('close');
};

afterEach(() => {
  vi.useRealTimers();
});

describe('JobQueue', () => {
  it('starts jobs straight away while there is room', async () => {
    const queue = new JobQueue(2, 4, 1000);
    const a = await queue.acquire(fakeResponse());
    const b = await queue.acquire(fakeResponse());
    expect(typeof a).toBe('function');
    expect(typeof b).toBe('function');
    expect(queue.runningCount).toBe(2);
  });

  it('runs waiting jobs in order as slots free up', async () => {
    const queue = new JobQueue(1, 4, 1000);
    const first = await queue.acquire(fakeResponse()) as () => void;
    const order: string[] = [];
    const second = queue.acquire(fakeResponse()).then((release) => { order.push('second'); return release; });
    const third = queue.acquire(fakeResponse()).then((release) => { order.push('third'); return release; });
    expect(queue.waitingCount).toBe(2);

    first();
    const releaseSecond = await second as () => void;
    expect(order).toEqual(['second']);
    expect(queue.runningCount).toBe(1);

    releaseSecond();
    await third;
    expect(order).toEqual(['second', 'third']);
  });

  it('ignores a second release of the same slot', async () => {
    const queue = new JobQueue(1, 4, 1000);
    const release = await queue.acquire(fakeResponse()) as () => void;
    release();
    release();
    expect(queue.runningCount).toBe(0);
  });

  it('refuses straight away when the waiting list is full', async () => {
    const queue = new JobQueue(1, 1, 1000);
    await queue.acquire(fakeResponse());
    queue.acquire(fakeResponse());
    expect(await queue.acquire(fakeResponse())).toBe('full');
  });

  it('gives up after the longest wait', async () => {
    vi.useFakeTimers();
    const queue = new JobQueue(1, 4, 5000);
    await queue.acquire(fakeResponse());
    const waiting = queue.acquire(fakeResponse());
    vi.advanceTimersByTime(5001);
    expect(await waiting).toBe('timeout');
    expect(queue.waitingCount).toBe(0);
  });

  it('drops a request that closes while waiting, and the slot goes to the next one', async () => {
    const queue = new JobQueue(1, 4, 1000);
    const first = await queue.acquire(fakeResponse()) as () => void;
    const leaving = fakeResponse();
    const gone = queue.acquire(leaving);
    const next = queue.acquire(fakeResponse());
    hangUp(leaving);
    expect(await gone).toBe('gone');
    first();
    expect(typeof await next).toBe('function');
  });

  it('refuses a request that has already closed', async () => {
    const queue = new JobQueue(1, 4, 1000);
    const res = fakeResponse();
    res.socket.destroyed = true;
    expect(await queue.acquire(res)).toBe('gone');
    expect(queue.runningCount).toBe(0);
  });
});

describe('isClosed', () => {
  it('is false for a live request and once the response has finished', () => {
    const res = fakeResponse();
    expect(isClosed(res)).toBe(false);
    res.writableEnded = true;
    res.socket = null;
    expect(isClosed(res)).toBe(false);
  });

  it('is true when the visitor has gone', () => {
    const res = fakeResponse();
    res.socket.destroyed = true;
    expect(isClosed(res)).toBe(true);
  });
});

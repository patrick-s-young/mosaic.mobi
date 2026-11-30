import { describe, expect, it, vi } from 'vitest';

// getLayout reads isMobileDevice when it's called, so each test can choose
const device = vi.hoisted(() => ({ isMobileDevice: true }));
vi.mock('@/app.config', () => device);

const { getLayout, CONTROLS_HEIGHT, CONTROLS_MAX_WIDTH } = await import('@/layout');

describe('getLayout on a phone', () => {
  it('uses the whole width for 1:1 when there is room for the controls', () => {
    const layout = getLayout(390, 844);
    expect(layout).toMatchObject({ width: 390, height: 844, landscape: false, square: 390, controlsWidth: 390 });
    expect(layout.tall).toEqual({ width: 390, height: 844 });
  });

  it('shrinks the 1:1 square on a short screen so the controls fit', () => {
    // an iPhone SE with Safari's toolbars showing
    const layout = getLayout(375, 553);
    expect(layout.square).toBe(553 - CONTROLS_HEIGHT);
    expect(layout.square + CONTROLS_HEIGHT).toBeLessThanOrEqual(553);
  });

  it('never makes the square smaller than 200', () => {
    expect(getLayout(320, 300).square).toBe(200);
  });

  it('puts the preview and the controls side by side in landscape', () => {
    const layout = getLayout(844, 390);
    expect(layout.landscape).toBe(true);
    expect(layout.square).toBe(390);
    expect(layout.tall).toEqual({ width: Math.round((390 * 9) / 16), height: 390 });
    expect(layout.controlsWidth).toBe(CONTROLS_MAX_WIDTH);
    expect(layout.square + layout.controlsWidth).toBeLessThanOrEqual(844);
  });

  it('keeps the controls no wider than 430 on a wide phone', () => {
    expect(getLayout(500, 1000).controlsWidth).toBe(CONTROLS_MAX_WIDTH);
  });
});

describe('getLayout on desktop', () => {
  it('uses the phone mockup\'s fixed screen, whatever the window size', () => {
    device.isMobileDevice = false;
    expect(getLayout(1920, 1080)).toMatchObject({ width: 414, height: 716, landscape: false, square: 414, controlsWidth: 414 });
    device.isMobileDevice = true;
  });
});

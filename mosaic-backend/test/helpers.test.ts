import { describe, expect, it } from 'vitest';
import { isValidRenderQuery } from '../lib/renderQuery';
import { HDR_TRANSFERS, parseFrameRate, toneMapFilter } from '../lib/MosaicServices/FFmpegService/utils/mediaFilters';

const VALID = { assetID: '0b7c4c3e-5d6a-4f1e-9c2b-1a2b3c4d5e6f', numTiles: '4', currentScrubberFrame: 'img011.jpg' };

describe('isValidRenderQuery', () => {
  it('accepts what the app sends', () => {
    expect(isValidRenderQuery(VALID)).toBe(true);
    expect(isValidRenderQuery({ ...VALID, assetID: '330055', aspectRatio: '9x16', sound: '1' })).toBe(true);
  });

  it.each([
    ['a path in the asset ID', { assetID: '../etc' }],
    ['a tile count the app does not offer', { numTiles: '5' }],
    ['a frame that is not imgNNN.jpg', { currentScrubberFrame: 'img011.jpg;rm' }],
    ['an unknown format', { aspectRatio: '4x5' }],
    ['a sound value other than 1', { sound: 'yes' }],
    ['a missing asset ID', { assetID: undefined }]
  ])('rejects %s', (_, change) => {
    expect(isValidRenderQuery({ ...VALID, ...change })).toBe(false);
  });
});

describe('parseFrameRate', () => {
  it.each([
    ['30/1', 30],
    ['60/1', 60],
    ['30000/1001', 30000 / 1001],
    ['25', 25],
    ['0/0', 0],
    [undefined, 0]
  ])('reads %s', (rate, expected) => {
    expect(parseFrameRate(rate)).toBeCloseTo(expected, 3);
  });
});

describe('toneMapFilter', () => {
  it('covers the HDR transfers iPhones and HDR cameras use', () => {
    expect(HDR_TRANSFERS).toEqual(['arib-std-b67', 'smpte2084']);
  });

  it('maps from the clip\'s transfer to standard 8-bit video with mobius', () => {
    const filter = toneMapFilter('arib-std-b67');
    expect(filter).toContain('zscale=tin=arib-std-b67');
    expect(filter).toContain('tonemap=tonemap=mobius');
    expect(filter).toMatch(/format=yuv420p$/);
  });
});

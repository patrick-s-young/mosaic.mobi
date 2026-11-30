import { describe, expect, it } from 'vitest';
import { createFfmpegFilterComplexStr } from '../lib/MosaicServices/FFmpegService/utils/createFfmpegFilterComplexStr';

// the same parameters renderMosaic passes
const buildGraph = (panelCount: number, outputSize: string) => createFfmpegFilterComplexStr({
  panelCount,
  sequenceCount: panelCount > 4 ? 3 : 4,
  fadeInToOutDuration: 2.0,
  inputDuration: 15,
  outputDuration: 15.0,
  outputFps: 25,
  outputSize,
  bgFrameHue: 'hue=s=0.1',
  preCropStr: ''
});

// splits a filter graph into chains and lists the [labels] each one reads and writes
const chains = (graph: string) => graph.split(';').map((chain) => chain.trim()).filter(Boolean).map((chain) => {
  const leading = chain.match(/^(\s*\[[^\]]+\]\s*)+/)?.[0] ?? '';
  const trailing = chain.match(/(\s*\[[^\]]+\]\s*)+$/)?.[0] ?? '';
  const labels = (text: string) => [...text.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1]);
  return { inputs: labels(leading), outputs: labels(trailing) };
});

const PANEL_COUNTS = [2, 3, 4, 6, 9];
const SIZES = ['1080x1080', '1080x1920'];
const GRID_LINES: Record<number, number> = { 2: 1, 3: 2, 4: 2, 6: 3, 9: 4 };

describe('createFfmpegFilterComplexStr', () => {
  for (const size of SIZES) {
    for (const panelCount of PANEL_COUNTS) {
      describe(`${panelCount} tiles, ${size}`, () => {
        const graph = buildGraph(panelCount, size);
        const parsed = chains(graph);
        const produced = parsed.flatMap((c) => c.outputs);
        const consumed = parsed.flatMap((c) => c.inputs);

        it('ends in [out]', () => {
          expect(produced).toContain('out');
          expect(consumed).not.toContain('out');
        });

        it('produces every label once and uses each one exactly once', () => {
          const STREAM_INPUTS = ['0:v', '1:v'];
          expect(new Set(produced).size).toBe(produced.length);
          for (const label of consumed.filter((l) => !STREAM_INPUTS.includes(l))) {
            expect(produced, `[${label}] is read but never written`).toContain(label);
          }
          for (const label of produced.filter((l) => l !== 'out')) {
            expect(consumed.filter((l) => l === label), `[${label}] should be read exactly once`).toHaveLength(1);
          }
        });

        it('cuts one clip per tile from the video', () => {
          expect(graph.match(/\[1:v\]/g)).toHaveLength(panelCount);
        });

        it('draws the white grid lines between tiles', () => {
          expect(graph.match(/drawbox=/g) ?? []).toHaveLength(GRID_LINES[panelCount]);
        });

        it('makes a canvas of the requested size and length', () => {
          expect(graph).toContain(`nullsrc=size=${size}:duration=15:rate=25`);
        });
      });
    }
  }
});

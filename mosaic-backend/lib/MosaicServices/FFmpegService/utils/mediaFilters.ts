// Small pure helpers for ffprobe output and the crop step's filters, kept apart
// from FFmpegService so they can be tested without starting the server.

// HDR video, such as an iPhone's (HLG) or most HDR cameras' (PQ), looks dull and
// grey when squeezed into ordinary 8-bit video, so it is tone mapped at the crop
// step. Mobius keeps normal colours as they are and compresses only highlights
// brighter than ordinary white; hable, the usual suggestion, darkens everything.
export const HDR_TRANSFERS = ['arib-std-b67', 'smpte2084'];

export const toneMapFilter = (transfer: string): string =>
  `, zscale=tin=${transfer}:pin=bt2020:min=bt2020nc:rin=tv:t=linear:npl=100, format=gbrpf32le, zscale=p=bt709, ` +
  'tonemap=tonemap=mobius:desat=0, zscale=t=bt709:m=bt709:r=tv, format=yuv420p';

// "60/1" or "30000/1001" from ffprobe
export const parseFrameRate = (rate: unknown): number => {
  const [num, den] = String(rate).split('/').map(Number);
  return den > 0 ? num / den : Number(num) || 0;
};

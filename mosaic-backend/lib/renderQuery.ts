// render query params flow into filesystem paths and ffmpeg args, so anything
// outside the shapes the frontend actually sends is rejected up front.
// assetIDs are random UUIDs, or numeric for older uploads and the bundled
// 330055 default.
const VALID_NUM_TILES = ['2', '3', '4', '6', '9'];
const VALID_ASPECT_RATIOS = ['1x1', '9x16'];
const ASSET_ID_PATTERN = /^(\d+|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;

export const isValidRenderQuery = (query: Record<string, unknown>): boolean =>
  ASSET_ID_PATTERN.test(String(query.assetID)) &&
  VALID_NUM_TILES.includes(String(query.numTiles)) &&
  /^img\d{3}\.jpg$/.test(String(query.currentScrubberFrame)) &&
  (query.aspectRatio === undefined || VALID_ASPECT_RATIOS.includes(String(query.aspectRatio))) &&
  (query.sound === undefined || query.sound === '1');

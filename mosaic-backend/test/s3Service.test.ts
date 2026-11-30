import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import S3Service from '../lib/MosaicServices/S3Service/S3Service';

let dir: string;
let service: S3Service;
let send: ReturnType<typeof vi.fn>;

// a stand-in for S3 that reads each file to the end, as the real one does, so
// no file is still being opened when a test deletes its folder
const fakeS3 = async (command: any) => {
  for await (const chunk of command.input.Body) void chunk;
  return {};
};

// the keys sent to S3 since the last check
const sentKeys = () => {
  const keys = send.mock.calls.map(([command]) => command.input.Key);
  send.mockClear();
  return keys;
};

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 's3service-'));
  writeFileSync(join(dir, 'upload.mov'), 'original video');
  writeFileSync(join(dir, 'manifest.json'), '{"renders":[]}');
  service = new S3Service();
  send = vi.fn(fakeS3);
  (service as any).client = { send };
});

afterEach(() => {
  service.forgetAsset('a1');
  service.forgetAsset('a2');
  rmSync(dir, { recursive: true, force: true });
});

describe('S3Service.uploadAsset', () => {
  it('uploads each file once, streamed with its length', async () => {
    await service.uploadAsset('a1', dir, ['upload.mov', 'manifest.json', 'missing.jpg']);
    expect(send).toHaveBeenCalledTimes(2);
    const input = send.mock.calls[0][0].input;
    expect(input.Key).toBe('assets/a1/upload.mov');
    expect(input.ContentLength).toBe('original video'.length);
    expect(typeof input.Body.pipe).toBe('function');
    sentKeys();

    // a second export of the same asset: nothing has changed, so nothing goes up
    await service.uploadAsset('a1', dir, ['upload.mov', 'manifest.json']);
    expect(sentKeys()).toEqual([]);
  });

  it('uploads a file again once it changes, and only that file', async () => {
    await service.uploadAsset('a1', dir, ['upload.mov', 'manifest.json']);
    sentKeys();
    writeFileSync(join(dir, 'manifest.json'), '{"renders":[{"numTiles":4}]}');
    writeFileSync(join(dir, 'mosaic_4.mp4'), 'new export');
    await service.uploadAsset('a1', dir, ['upload.mov', 'manifest.json', 'mosaic_4.mp4']);
    expect(sentKeys()).toEqual(['assets/a1/manifest.json', 'assets/a1/mosaic_4.mp4']);
  });

  it('keeps assets apart', async () => {
    await service.uploadAsset('a1', dir, ['upload.mov']);
    await service.uploadAsset('a2', dir, ['upload.mov']);
    expect(sentKeys()).toEqual(['assets/a1/upload.mov', 'assets/a2/upload.mov']);
  });

  it('remembers across services, since the export route and the sweep each have one', async () => {
    await service.uploadAsset('a1', dir, ['upload.mov']);
    const sweepService = new S3Service();
    const sweepSend = vi.fn();
    (sweepService as any).client = { send: sweepSend };
    await sweepService.uploadAsset('a1', dir, ['upload.mov']);
    expect(sweepSend).not.toHaveBeenCalled();
  });

  it('does not count a failed upload as done', async () => {
    send.mockImplementationOnce(async (command: any) => {
      await fakeS3(command);
      throw new Error('network');
    });
    await expect(service.uploadAsset('a1', dir, ['upload.mov'])).rejects.toThrow('network');
    sentKeys();
    await service.uploadAsset('a1', dir, ['upload.mov']);
    expect(sentKeys()).toEqual(['assets/a1/upload.mov']);
  });

  it('uploads everything again after the asset is forgotten', async () => {
    await service.uploadAsset('a1', dir, ['upload.mov']);
    sentKeys();
    service.forgetAsset('a1');
    await service.uploadAsset('a1', dir, ['upload.mov']);
    expect(sentKeys()).toEqual(['assets/a1/upload.mov']);
  });
});

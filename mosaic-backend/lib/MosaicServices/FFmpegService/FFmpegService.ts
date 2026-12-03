import { spawn } from 'child_process';
import ffprobe from 'ffprobe';
import { createFfmpegFilterComplexStr } from './utils/createFfmpegFilterComplexStr';
import { HDR_TRANSFERS, parseFrameRate, toneMapFilter } from './utils/mediaFilters';
import env from '../../environment';
import { Request, Response } from 'express';
import { io } from '../../App';
import failureLog from '../FailureLogService/FailureLogService';
import { randomUUID } from 'crypto';
import ffmpegJobs, { FFMPEG_THREADS, Refusal, Release, isClosed } from '../JobQueue/JobQueue';
const fs = require('fs');

// FFmpeg and ffprobe come from the image's Alpine packages, which get security
// fixes, rather than from npm packages that bundled a 2018 build
const FFMPEG_PATH = process.env.FFMPEG_PATH || 'ffmpeg';
const FFPROBE_PATH = process.env.FFPROBE_PATH || 'ffprobe';

// the two supported output aspect ratios and their canvas dimensions
const ASPECT_OUTPUT = {
  '1x1': { size: '1080x1080', crop: 1080 / 1080, cropped: 'cropped.mov' },
  '9x16': { size: '1080x1920', crop: 1080 / 1920, cropped: 'cropped_9x16.mov' }
} as const;

type AspectRatio = keyof typeof ASPECT_OUTPUT;

// the editor expects this many background frames per aspect ratio (SCRUBBER_FRAMES_MAX)
const REQUIRED_FRAMES = 20;
const STDERR_TAIL_LENGTH = 300;
// longest clip used, matching the export, and the shortest that can fill a tile
const MAX_CLIP_SECONDS = 15;
const MIN_CLIP_SECONDS = 2;
// the original sound fades out over the end of the export rather than cutting off
const AUDIO_FADE_SECONDS = 1;
// faster sources are reduced to this at the crop step. The export is 25 fps and
// the previews 24, so the extra frames of a 60 fps or slow-motion clip only cost
// memory (about 320 MB more per render at 60 fps).
const MAX_SOURCE_FPS = 30;
// Encoder settings, chosen on real iPhone 1080p clips with the container pinned
// to two cores like the server (Nov 2026). Against a near-lossless export the
// old ones (crop ultrafast/28, default-quality JPEG background, export
// veryfast/26) scored 14.4-16.1 dB SSIM; these score 16.5-18.2 dB. On a 12 s
// clip, uploads took 8.4-8.9 s instead of 6.9 s and exports about 0.2 s longer,
// with no more memory; exports are about 45% larger (about 5 MB for 15 s).
// - the crops every export is made from, so their quality carries through. CRF
//   20 scored another 0.5 dB but added about 1 s more to each upload, and a
//   slower preset (superfast) doubled the time and memory for no gain.
const CROP_ENCODE = ['-preset', 'ultrafast', '-crf', '23'];
// - the export itself
const EXPORT_ENCODE = ['-preset', 'veryfast', '-crf', '23'];
// - the export's background frame: q2 measured the same as the best JPEG
const EXPORT_BACKGROUND_JPEG_QUALITY = '2';
// - the editor's background frames, which every phone downloads (20 per
//   format). At 1080 wide they were a bigger download than the preview video.
//   540 wide at q3 is about half the size (35-43 KB per 9:16 frame instead of
//   79-86 KB) and looked the same on an iPhone-sized screen behind the tiles.
//   A fixed quality also keeps short clips' frames as good as long ones'.
const EDITOR_BACKGROUND_FILTER = 'scale=540:-2:flags=lanczos';
const EDITOR_BACKGROUND_JPEG_QUALITY = '3';


interface FfmpegResult {
  ok: boolean;
  code: number | null;
  signal: string | null;
  stderrTail: string;
  clientGone?: boolean;
}

export default class FFmpegService {
  public probeVideo (req: Request, res: Response, next: any) {
    const assetID = res.locals.assetID
    const inputPath  = `${env.getVolumnPath()}/${assetID}/${res.locals.probeFile ?? 'upload.mov'}`;
    console.log(`++ probeVideo inputPath: ${inputPath}`)
    ffprobe(inputPath, { path: FFPROBE_PATH })
      .then(function (info, err) {
        if (err) console.log(`ffprobe err status: ${err}`);
        for (const key in Object.entries(info.streams)) {
          if (info.streams[key].codec_type === 'video') {
            res.locals.videoUpload = {
              width: info.streams[key].width,
              height: info.streams[key].height,
              duration: info.streams[key].duration,
              totalFrames: info.streams[key].nb_frames,
              frameRate: parseFrameRate(info.streams[key].avg_frame_rate),
              colorTransfer: info.streams[key].color_transfer
            }
          }
        }
        if (!res.locals.videoUpload) {
          failureLog.respond(req, res, { stage: 'processing', reason: 'unreadable_video', status: 422, detail: 'no video stream' });
          return;
        }
        res.locals.videoUpload.hasAudio = info.streams.some((stream) => stream.codec_type === 'audio');

        // on upload, keep only the window chosen on the trim screen, and never
        // more than the export's length, whatever the browser sent
        const fullDuration = Number(res.locals.videoUpload.duration);
        if (res.locals.trimStart !== undefined && Number.isFinite(fullDuration)) {
          const start = res.locals.trimStart;
          if (fullDuration - start < MIN_CLIP_SECONDS) {
            failureLog.respond(req, res, { stage: 'processing', reason: 'too_short', status: 422, detail: `start ${start}s of ${fullDuration}s` });
            return;
          }
          const duration = Math.min(MAX_CLIP_SECONDS, fullDuration - start);
          res.locals.trim = { start, duration };
          res.locals.videoUpload.duration = duration;
          res.locals.videoUpload.totalFrames = Math.round(Number(res.locals.videoUpload.totalFrames) * duration / fullDuration);
        }
        next();
      })
      // a missing/unreadable upload.mov must fail the request, not reject
      // unhandled — that terminates the whole node process. During a render it
      // means the asset was archived, so the user has to upload it again.
      .catch((err) => {
        console.log(`probeVideo err: ${err}`);
        const isRender = req.path.startsWith('/render');
        failureLog.respond(req, res, {
          stage: isRender ? 'render' : 'processing',
          reason: isRender ? 'asset_expired' : 'unreadable_video',
          status: isRender ? 404 : 422
        });
      });
  }

  // spawns ffmpeg and always resolves with how it ended, so every caller can
  // decide what a failure means; optional onProgress receives the current frame
  // number parsed from stderr. Pass stopWhenClosed to stop ffmpeg if that response
  // closes early, so a cancelled export gives its memory and CPU straight back.
  // Threads are capped for every run: by default ffmpeg starts one per core for
  // each encoder and filter graph, which multiplies its memory. The last
  // argument is always the output, so the encoder cap goes just before it.
  private runFfmpeg (args: string[], onProgress?: (frame: string) => void, stopWhenClosed?: Response): Promise<FfmpegResult> {
    return new Promise((resolve) => {
      let stderrTail = '';
      let clientGone = false;
      if (stopWhenClosed && isClosed(stopWhenClosed)) {
        resolve({ ok: false, code: null, signal: null, stderrTail: '', clientGone: true });
        return;
      }
      const threads = String(FFMPEG_THREADS);
      const cappedArgs = ['-filter_complex_threads', threads, ...args.slice(0, -1), '-threads', threads, args[args.length - 1]];
      try {
        const proc = spawn(FFMPEG_PATH, cappedArgs);
        proc.stderr?.setEncoding('utf8');
        proc.stderr?.on('data', function (data) {
          stderrTail = (stderrTail + data).slice(-STDERR_TAIL_LENGTH);
          if (!onProgress) return;
          const lines = data.split(/\s+/);
          if (lines[0] === 'frame=') onProgress(lines[1]);
        });
        const onClientGone = () => {
          clientGone = true;
          proc.kill('SIGKILL');
        };
        stopWhenClosed?.once('close', onClientGone);
        proc.on('close', (code, signal) => {
          stopWhenClosed?.off('close', onClientGone);
          resolve({ ok: code === 0, code, signal, stderrTail, clientGone });
        });
        proc.on('error', (err) => resolve({ ok: false, code: null, signal: null, stderrTail: String(err) }));
      } catch (err) {
        // spawn itself throws on some errors, such as ENOMEM
        resolve({ ok: false, code: null, signal: null, stderrTail: String(err) });
      }
    });
  }

  private emitProgress (req: Request, progress: { actionName: string, currentFrame: string, totalFrames: number | string }) {
    const sessionId = failureLog.sessionIdFrom(req);
    if (sessionId !== 'unknown') io.to(sessionId).emit('ffmpegProgress', progress);
  }

  // answers the request if any ffmpeg run failed; returns true when it did.
  // A signal means something killed ffmpeg, usually the out-of-memory killer.
  private failedFfmpeg (req: Request, res: Response, stage: string, step: string, results: FfmpegResult[]): boolean {
    const failed = results.find((result) => !result.ok);
    if (!failed) return false;
    // the visitor cancelled, so ffmpeg was stopped on purpose
    if (results.some((result) => result.clientGone)) {
      console.log(`${step}: stopped, client disconnected`);
      return true;
    }
    const ending = failed.signal ? `signal ${failed.signal}` : `exit ${failed.code}`;
    failureLog.respond(req, res, {
      stage,
      reason: failed.signal ? 'ffmpeg_killed' : 'ffmpeg_failed',
      status: 500,
      detail: `${step} ${ending}: ${failed.stderrTail}`
    });
    return true;
  }

  // Waits for a free ffmpeg slot. When the queue is full or the wait runs out,
  // it answers the request as busy; when the visitor has already gone, there's
  // no one to answer. Either way it returns undefined and the job must not run.
  private async waitForSlot (req: Request, res: Response, stage: string): Promise<Release | undefined> {
    const waitStart = Date.now();
    const slot: Release | Refusal = await ffmpegJobs.acquire(res);
    if (typeof slot === 'function') {
      const waited = Date.now() - waitStart;
      if (waited >= 100) console.log(`${stage}: waited ${waited}ms for an ffmpeg slot`);
      return slot;
    }
    if (slot === 'gone') {
      console.log(`${stage}: client disconnected while waiting for an ffmpeg slot`);
      return undefined;
    }
    failureLog.respond(req, res, {
      stage,
      reason: 'busy',
      status: 503,
      detail: `${slot}: ${ffmpegJobs.runningCount} running, ${ffmpegJobs.waitingCount} waiting`
    });
    return undefined;
  }

  // upload processing holds one slot for all its steps, until the response
  // ends. Its ffmpeg runs stop if the visitor cancels, so the slot frees then.
  public async queueProcessing (req: Request, res: Response, next: any) {
    const release = await this.waitForSlot(req, res, 'processing');
    if (!release) return;
    res.once('close', release);
    next();
  }

  // input options that read only the trimmed window of upload.mov. As input
  // options, -ss seeks accurately because the video is re-encoded.
  private trimInput (res: Response): string[] {
    const trim = res.locals.trim;
    return trim ? ['-ss', String(trim.start), '-t', String(trim.duration)] : [];
  }

  // largest centered crop matching targetAspect (w/h), with even dimensions.
  // Written as expressions so it is evaluated against the frame ffmpeg actually
  // decoded: phones store portrait video as landscape plus a rotation flag, and
  // ffmpeg autorotates before filtering, so ffprobe's width/height would be
  // swapped for those files. crop centers by default when x/y are omitted.
  private buildCrop (targetAspect: number) {
    const width = `trunc(min(iw,ih*${targetAspect})/2)*2`;
    const height = `trunc(min(ih,iw/${targetAspect})/2)*2`;
    return `'${width}':'${height}'`;
  }

  // produces both the 1:1 (cropped.mov, 1080x1080) and 9:16 (cropped_9x16.mov,
  // 1080x1920) source crops so either aspect ratio can be rendered later. One
  // ffmpeg decodes the upload once and splits it: decoding is the heavy part,
  // and with 4K HDR it cut peak memory from 940 MB to 580 MB on two cores.
  public async cropVideo (req: Request, res: Response, next: any) {
    const assetID = res.locals.assetID
    const dir = `${env.getVolumnPath()}/${assetID}`;
    const inputPath = `${dir}/upload.mov`;
    const { duration, frameRate } = res.locals.videoUpload;
    const capFps = frameRate > MAX_SOURCE_FPS + 0.5;
    const fps = capFps ? `fps=${MAX_SOURCE_FPS}, ` : '';
    const totalFrames = capFps ? Math.round(Number(duration) * MAX_SOURCE_FPS) : res.locals.videoUpload.totalFrames;
    const { colorTransfer } = res.locals.videoUpload;
    const toneMap = HDR_TRANSFERS.includes(colorTransfer) ? toneMapFilter(colorTransfer) : '';
    if (toneMap) console.log(`cropVideo: tone mapping ${colorTransfer} HDR`);

    const squareCrop = this.buildCrop(ASPECT_OUTPUT['1x1'].crop);
    const wideCrop = this.buildCrop(ASPECT_OUTPUT['9x16'].crop);

    // runFfmpeg caps the last output's encoder threads; the first output's cap
    // is given here
    const encode = ['-pix_fmt', 'yuv420p', ...CROP_ENCODE, '-an'];
    const result = await this.runFfmpeg(
      [
        ...this.trimInput(res), '-i', inputPath,
        '-filter_complex', `[0:v] ${fps}split=2 [s1][s2]; [s1] crop=${squareCrop}, scale=1080:-1${toneMap} [square]; [s2] crop=${wideCrop}, scale=1080:1920${toneMap} [wide]`,
        '-map', '[square]', ...encode, '-threads', String(FFMPEG_THREADS), '-y', `${dir}/cropped.mov`,
        '-map', '[wide]', ...encode, '-y', `${dir}/cropped_9x16.mov`
      ],
      (frame) => this.emitProgress(req, { actionName: 'Cropping', currentFrame: frame, totalFrames }),
      res
    );
    if (this.failedFfmpeg(req, res, 'processing', 'crop', [result])) return;
    console.log(`cropVideo > done (1x1 + 9x16)`);
    next();
  }

  // 320px-wide preview sources for the on-device canvas, one per aspect ratio
  public async resizeVideo (req: Request, res: Response, next: any) {
    const assetID = res.locals.assetID
    const dir = `${env.getVolumnPath()}/${assetID}`;
    // the previews are 24fps, whatever the source's frame rate
    const totalFrames = Math.round(Number(res.locals.videoUpload.duration) * 24);

    const results = await Promise.all([
      this.runFfmpeg(
        ['-i', `${dir}/cropped.mov`, '-filter_complex', `[0:v] scale=320:-1,fps=24 [final]`, '-g', '12', '-pix_fmt', 'yuv420p', '-preset', 'ultrafast', '-crf', '28', '-map', '[final]', '-an', '-y', `${dir}/resized.mov`],
        (frame) => this.emitProgress(req, { actionName: 'Resizing', currentFrame: frame, totalFrames }),
        res
      ),
      // 320x576 (both multiples of 16). The height is macroblock-aligned so
      // iOS/WebKit can draw this preview video to a <canvas>; a non-aligned
      // height (e.g. 568) renders blank on iOS. Kept in sync with getAspectHeight.
      this.runFfmpeg(
        ['-i', `${dir}/cropped_9x16.mov`, '-filter_complex', `[0:v] scale=320:576,fps=24 [final]`, '-g', '12', '-pix_fmt', 'yuv420p', '-preset', 'ultrafast', '-crf', '28', '-map', '[final]', '-an', '-y', `${dir}/resized_9x16.mov`],
        undefined,
        res
      )
    ]);
    if (this.failedFfmpeg(req, res, 'processing', 'resize', results)) return;
    console.log(`resizeVideo > done (1x1 + 9x16)`);
    if (res.locals.videoUpload.hasAudio) res.locals.hasAudio = await this.extractAudio(dir, this.trimInput(res), res);
    next();
  }

  // the original sound as a small file for the preview and the export. A failure
  // here isn't a failed upload: the video just won't offer the sound option.
  private async extractAudio (dir: string, trimInput: string[], res: Response): Promise<boolean> {
    const audioPath = `${dir}/audio.m4a`;
    const result = await this.runFfmpeg([...trimInput, '-i', `${dir}/upload.mov`, '-map', '0:a:0', '-vn', '-c:a', 'aac', '-b:a', '128k', '-y', audioPath], undefined, res);
    if (result.ok) return true;
    console.log(`extractAudio err: ${result.stderrTail}`);
    fs.rmSync(audioPath, { force: true });
    return false;
  }

  // desaturated background frames for each aspect ratio: imgNNN.jpg and
  // imgNNN_9x16.jpg, 540 wide, for the editor, and the same frames at full
  // size and high quality, bgNNN.jpg and bgNNN_9x16.jpg, for the export. One
  // decode writes both sets, so they're always the same moments.
  public async exportFrames (req: Request, res: Response, next: any) {
    const assetID = res.locals.assetID
    const dir = `${env.getVolumnPath()}/${assetID}`;
    const { duration } = res.locals.videoUpload;
    const frameInterval = 18 / (duration - 1);
    const totalFrames = Math.round(Number(duration) * frameInterval);
    const frames = (suffix: string) => {
      const rate = ['-r', frameInterval.toString()];
      return [
        '-i', `${dir}/${suffix ? 'cropped_9x16' : 'cropped'}.mov`,
        '-vf', `hue=s=0.1,${EDITOR_BACKGROUND_FILTER}`, ...rate, '-q:v', EDITOR_BACKGROUND_JPEG_QUALITY,
        '-threads', String(FFMPEG_THREADS), `${dir}/img%03d${suffix}.jpg`,
        '-vf', 'hue=s=0.1', ...rate, '-q:v', EXPORT_BACKGROUND_JPEG_QUALITY, `${dir}/bg%03d${suffix}.jpg`
      ];
    };

    const results = await Promise.all([
      this.runFfmpeg(
        frames(''),
        (frame) => this.emitProgress(req, { actionName: 'Exporting', currentFrame: frame, totalFrames }),
        res
      ),
      this.runFfmpeg(frames('_9x16'), undefined, res)
    ]);
    if (this.failedFfmpeg(req, res, 'processing', 'export', results)) return;

    // ffmpeg can exit cleanly having written nothing useful (very short clips,
    // or containers with no stream duration), and the editor can't open without
    // a full set of frames
    const files: string[] = fs.readdirSync(dir);
    const squareFrames = files.filter((file) => /^img\d{3}\.jpg$/.test(file)).length;
    const wideFrames = files.filter((file) => /^img\d{3}_9x16\.jpg$/.test(file)).length;
    if (squareFrames < REQUIRED_FRAMES || wideFrames < REQUIRED_FRAMES) {
      failureLog.respond(req, res, {
        stage: 'processing',
        reason: 'missing_frames',
        status: 422,
        detail: `1x1=${squareFrames} 9x16=${wideFrames} duration=${duration}`
      });
      return;
    }
    res.locals.status = 'success';
    console.log(`exportFrames > done (1x1 + 9x16)`);
    next();
  }


  public async renderMosaic  (req: Request, res: Response, next: any) {
    const aspectRatio: AspectRatio = res.locals.aspectRatio === '9x16' ? '9x16' : '1x1';
    const { size: outputSize, cropped: croppedName } = ASPECT_OUTPUT[aspectRatio];

    const inputDuration = res.locals.videoUpload.duration;
    const outputFps = 25;
    const filterParams = {
      panelCount: res.locals.numTiles,
      sequenceCount: res.locals.numTiles > 4 ? 3 : 4,
      fadeInToOutDuration: 2.0,
      outputDuration: 15.0,
      outputFps,
      outputSize,
      bgFrameHue: 'hue=s=0.1',
      inputDuration
    }
    // the rendered output always has a fixed duration/frame rate regardless of
    // the source clip's length, so progress must be tracked against the
    // output's own frame count rather than the uploaded video's totalFrames
    const totalOutputFrames = filterParams.outputDuration * filterParams.outputFps;
    const assetID = res.locals.assetID
    const outputDirectory = `${env.getVolumnPath()}/${assetID}`;
    const inputPath  = `${outputDirectory}/${croppedName}`;
    // the frontend sends the base frame name (e.g. img010.jpg); the 9:16
    // background frames carry a _9x16 suffix, which the backend owns
    const baseFrame = String(res.locals.currentScrubberFrame);
    const bgFrameName = aspectRatio === '9x16' ? baseFrame.replace(/\.jpg$/i, '_9x16.jpg') : baseFrame;
    // the high-quality copy of that frame; uploads from before it existed only
    // have the editor's copy, which was full size then
    const exportFramePath = `${outputDirectory}/${bgFrameName.replace(/^img/, 'bg')}`;
    const bgImagePath = fs.existsSync(exportFramePath) ? exportFramePath : `${outputDirectory}/${bgFrameName}`;
    // cache key is aspect ratio + source video (assetID) + background frame +
    // tile pattern; an identical combination has already produced this exact
    // output, so it's safe to reuse instead of re-encoding
    const scrubberFrameBase = baseFrame.replace(/\.[^/.]+$/, '').replace(/_9x16$/, '');
    // version segment in the cache key: bump it whenever the render output
    // changes visually (e.g. the white grid) so pre-change cached renders are
    // never reused for identical source/frame/tile params. 'h' = grid lines, and
    // drops renders cached before ffmpeg's exit status was checked, which may be
    // corrupt. 'i' = the higher-quality encoder settings.
    const audioPath = `${outputDirectory}/audio.m4a`;
    const withSound = res.locals.sound === '1' && fs.existsSync(audioPath);
    const outputFilename = `mosaic_i_${aspectRatio}_${res.locals.numTiles}_${scrubberFrameBase}${withSound ? '_sound' : ''}.mp4`;
    const outputPath = `${outputDirectory}/${outputFilename}`;
    const thumbnailFilename = outputFilename.replace(/\.mp4$/, '.jpg');
    const thumbnailPath = `${outputDirectory}/${thumbnailFilename}`;
    res.locals.outputFilename = outputFilename;
    res.locals.thumbnailFilename = thumbnailFilename;
    res.locals.aspectRatio = aspectRatio;

    if (fs.existsSync(outputPath)) {
      console.log(`renderMosaic: reusing cached render at ${outputPath}`);
      res.locals.status = 'success';
      this.generateThumbnail(outputPath, thumbnailPath).then(() => next());
      return;
    }

    // encode to a temporary name and rename only on success, so a failed or
    // killed ffmpeg can never leave a broken file at the cached path. The name
    // is unique so identical simultaneous requests can't write over each other,
    // and it stays out of the 'mosaic_' archive filter.
    // only renders that aren't cached wait for a slot
    const release = await this.waitForSlot(req, res, 'render');
    if (!release) return;
    const tempPath = `${outputDirectory}/tmp_${randomUUID()}_${outputFilename}`;
    const ffmpegFilterComplexStr = createFfmpegFilterComplexStr(filterParams);
    const result = await this.runFfmpeg(
      [
        '-i', bgImagePath, '-i', inputPath,
        ...(withSound ? ['-stream_loop', '-1', '-i', audioPath] : []),
        '-filter_complex', ffmpegFilterComplexStr,
        // the background is a JPEG, which is full range, and FFmpeg 8 carries
        // that through to the export. Standard (limited) range plays the same
        // everywhere, including players that ignore the range flag.
        '-pix_fmt', 'yuv420p', '-color_range', 'tv', '-movflags', '+faststart', ...EXPORT_ENCODE, '-map', '[out]',
        // the sound plays from the start and loops to fill the export
        ...(withSound
          ? ['-map', '2:a', '-af', `afade=t=out:st=${filterParams.outputDuration - AUDIO_FADE_SECONDS}:d=${AUDIO_FADE_SECONDS}`, '-c:a', 'aac', '-b:a', '160k', '-t', String(filterParams.outputDuration)]
          : ['-an']),
        '-y', tempPath
      ],
      (frame) => this.emitProgress(req, { actionName: 'Rendering', currentFrame: frame, totalFrames: totalOutputFrames }),
      res
    ).finally(release);
    if (result.clientGone) {
      fs.rmSync(tempPath, { force: true });
      console.log(`renderMosaic : stopped, client disconnected`);
      return;
    }
    if (this.failedFfmpeg(req, res, 'render', 'render', [result])) {
      fs.rmSync(tempPath, { force: true });
      return;
    }
    fs.renameSync(tempPath, outputPath);
    res.locals.status = 'success';
    console.log(`renderMosaic : done`);
    this.generateThumbnail(outputPath, thumbnailPath).then(() => next());
  }

  // grabs a single frame from a rendered video for use as an admin-report thumbnail;
  // failures are swallowed so a broken thumbnail never blocks the render response
  private generateThumbnail (videoPath: string, thumbnailPath: string): Promise<void> {
    return new Promise((resolve) => {
      if (fs.existsSync(thumbnailPath)) {
        resolve();
        return;
      }
      const proc = spawn(FFMPEG_PATH, ['-i', videoPath, '-ss', '1', '-frames:v', '1', '-y', thumbnailPath]);
      proc.on('close', () => resolve());
      proc.on('error', (err) => {
        console.log(`generateThumbnail err: ${err}`);
        resolve();
      });
    });
  }

}

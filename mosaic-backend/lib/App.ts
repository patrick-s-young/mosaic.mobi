const express = require('express');
import * as bodyParser from "body-parser";
import { MosaicRoutes } from "./MosaicRoutes";
import { AdminRoutes } from "./AdminRoutes";
const expressFileUpload = require('express-fileupload');
import { Server } from 'socket.io';
import { createServer } from 'http';
import env from './environment';
import { NextFunction, Request, Response } from 'express';
import failureLog from './MosaicServices/FailureLogService/FailureLogService';
import RateLimiter from './MosaicServices/RateLimiter/RateLimiter';
import fs from 'fs';

const MINUTE = 60 * 1000;

const app = express();
// requests arrive through the load balancer and then nginx, each adding the
// address it saw to X-Forwarded-For. Trusting exactly those two hops gives the
// visitor's real address; trusting all of them would let a visitor choose their
// own, and get around the rate limits.
app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS ?? 2));

// before the body is parsed, so a rejected upload is never read into memory
app.use('/uploadvideo', new RateLimiter('upload', 12, 15 * MINUTE).middleware());
app.use('/render', new RateLimiter('render', 40, 15 * MINUTE).middleware());
app.use('/api/failure', new RateLimiter(null, 30, MINUTE).middleware());

app.use(bodyParser.urlencoded({ extended: false }));
app.use(expressFileUpload());
// the volume also holds originals, manifests (with location) and the failure
// log, so only the files the editor loads are public
const PUBLIC_UPLOAD_FILE = /^\/[^/]+\/(resized(_9x16)?\.mov|img\d{3}(_9x16)?\.jpg|audio\.m4a)$/;
// an upload's ID is unique and its files never change, so they can be kept. The
// demo asset keeps the same URLs across deploys, so it has to be able to refresh.
const setUploadCacheHeaders = (res: Response, filePath: string) => {
  res.setHeader('Cache-Control', filePath.includes('/330055/')
    ? 'public, max-age=86400'
    : 'private, max-age=31536000, immutable');
};
app.use('/uploads',
  (req: Request, res: Response, next: NextFunction) => {
    if (PUBLIC_UPLOAD_FILE.test(req.path)) return next();
    res.status(404).send({ error: true, message: 'Not found' });
  },
  express.static(`${env.getVolumnPath()}`, { setHeaders: setUploadCacheHeaders })
);
// for the container health check only; nginx doesn't route it. Healthy means
// the server is answering and can write to the video volume.
app.get('/health', (req: Request, res: Response) => {
  try {
    fs.accessSync(env.getVolumnPath(), fs.constants.W_OK);
    res.json({ status: 'ok' });
  } catch (err) {
    res.status(503).json({ status: 'volume_not_writable' });
  }
});
// admin routes must be registered before MosaicRoutes, which ends in a
// catch-all 404 handler that would otherwise swallow every other route
const adminRoutes = new AdminRoutes();
adminRoutes.route(app);
const mosaicRoutes = new MosaicRoutes();
mosaicRoutes.route(app);

// Create HTTP server from Express app
const httpServer = createServer(app);

// Attach Socket.IO to the HTTP server
const io = new Server(httpServer);

// each browser joins a room named after its session, so ffmpeg progress reaches
// only the visitor whose job it is
io.on('connection', (socket) => {
  const sessionId = failureLog.cleanSessionId(socket.handshake.auth?.sessionId);
  if (sessionId !== 'unknown') socket.join(sessionId);
});

export { app, io, httpServer };
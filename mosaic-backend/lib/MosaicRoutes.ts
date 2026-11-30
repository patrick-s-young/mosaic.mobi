import { Application, NextFunction, Request, Response } from 'express';
import { MosaicController } from './MosaicController';
import failureLog from './MosaicServices/FailureLogService/FailureLogService';
import env from './environment';
const express = require('express');

import { isValidRenderQuery } from './renderQuery';

export class MosaicRoutes {
  private mosaicController: MosaicController = new MosaicController();

  public route(app: Application) {
    app.post('/uploadvideo',
      (req, res, next) => this.mosaicController.uploadVideo(req, res, next),
      (req, res, next) => this.mosaicController.createManifest(req, res, next),
      (req, res, next) => this.mosaicController.probeVideo(req, res, next),
      (req, res, next) => this.mosaicController.queueProcessing(req, res, next),
      (req, res, next) => this.mosaicController.cropVideo(req, res, next),
      (req, res, next) => this.mosaicController.resizeVideo(req, res, next),
      (req, res, next) => this.mosaicController.exportFrames(req, res, next),
      (req, res, next) => res.status(200).json({assetID: res.locals.assetID, hasAudio: res.locals.hasAudio === true})
     );

    app.get('/render/mosaic',
      (req, res, next) => {
        if (!isValidRenderQuery(req.query)) {
          return res.status(400).send({ error: true, stage: 'render', reason: 'invalid_request' });
        }
        res.locals = { ...res.locals, ...req.query }
        // set after the query, so a request can't choose which file is read. The
        // cropped source is already trimmed, so its length is the one to use.
        res.locals.probeFile = 'cropped.mov';
        delete res.locals.trimStart;
        this.mosaicController.probeVideo(req, res, next)
      },
      (req, res, next) => this.mosaicController.renderMosaic(req, res, next),
      (req, res, next) => this.mosaicController.recordRender(req, res, next),
      (req, res, next) => res.download(`${env.getVolumnPath()}/${req.query.assetID}/${res.locals.outputFilename}`)
    );
     
    // failures only the browser can see; text() rather than json() so a bad
    // body gets a clean 400 from the service instead of a parser error
    app.post('/api/failure',
      express.text({ type: '*/*', limit: '2kb' }),
      (req: Request, res: Response) => failureLog.reportFromClient(req, res)
    );

    app.all('*', 
      function (req: Request, res: Response) {
        res.status(404).send({ error: true, message: 'Check your URL please' });
    });

    // anything thrown in a route still reaches the client as a failure it can
    // show, rather than an HTML stack trace
    app.use((err: any, req: Request, res: Response, next: NextFunction) => {
      console.error(err);
      failureLog.respond(req, res, {
        stage: req.path.startsWith('/render') ? 'render' : 'upload',
        reason: 'server_error',
        status: err?.status ?? 500,
        detail: String(err)
      });
    });
  }
}

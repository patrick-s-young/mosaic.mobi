import { combineReducers } from '@reduxjs/toolkit';
import navSlice  from '@components/Navigation/nav.slice';
import uploadSlice from '@components/UploadVideo/upload.slice';
import scrubberSlice from '@components/Scrubber/scrubber.slice';
import mosaicSlice from '@components/MosaicTiles/mosaicTiles.slice';
import appSlice from '@/app.slice';
import renderSlice from '@components/RenderMosaic/renderMosaic.slice';

const rootReducer = combineReducers({
  app: appSlice,
  mosaic: mosaicSlice,
  nav: navSlice,
  render: renderSlice,
  scrubber: scrubberSlice,
  upload: uploadSlice
});



export default rootReducer;


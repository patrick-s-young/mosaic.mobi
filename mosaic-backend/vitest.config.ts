import { realpathSync } from 'fs';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // the folder's real path: on Windows a shell can report the drive letter in
  // lower case, and Vitest then loads some modules twice under both spellings
  root: realpathSync.native(__dirname),
  test: {
    include: ['test/**/*.test.ts']
  }
});

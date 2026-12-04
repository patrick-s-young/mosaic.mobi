import express from 'express';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import { afterEach, describe, expect, it } from 'vitest';
import { AdminRoutes } from '../lib/AdminRoutes';

let server: Server | undefined;
const savedPassword = process.env.ADMIN_PASSWORD;

// mounts the admin routes on a fresh app with the given password, and returns its address
const startAdmin = async (password: string | undefined): Promise<string> => {
  if (password === undefined) delete process.env.ADMIN_PASSWORD;
  else process.env.ADMIN_PASSWORD = password;
  const app = express();
  new AdminRoutes().route(app);
  server = await new Promise<Server>((ready) => {
    const started = app.listen(0, '127.0.0.1', () => ready(started));
  });
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
};

const basic = (user: string, password: string) =>
  ({ Authorization: `Basic ${Buffer.from(`${user}:${password}`).toString('base64')}` });

afterEach(async () => {
  await new Promise((done) => server?.close(done));
  server = undefined;
  if (savedPassword === undefined) delete process.env.ADMIN_PASSWORD;
  else process.env.ADMIN_PASSWORD = savedPassword;
});

describe('admin routes', () => {
  for (const [label, password] of [['unset', undefined], ['empty', '']] as const) {
    it(`are turned off when ADMIN_PASSWORD is ${label}, even for a blank password`, async () => {
      const base = await startAdmin(password);
      for (const path of ['/admin', '/admin/api/assets', '/admin/api/failures', '/admin/api/video-url?assetID=a&filename=b']) {
        const response = await fetch(`${base}${path}`, { headers: basic('admin', '') });
        expect(response.status, path).toBe(503);
        // no sign-in prompt to try passwords against
        expect(response.headers.get('www-authenticate'), path).toBeNull();
      }
    });
  }

  it('ask for the password when one is set, and accept only that one', async () => {
    const base = await startAdmin('correct-horse');
    expect((await fetch(`${base}/admin/api/failures`)).status).toBe(401);
    expect((await fetch(`${base}/admin/api/failures`, { headers: basic('admin', '') })).status).toBe(401);
    expect((await fetch(`${base}/admin/api/failures`, { headers: basic('admin', 'wrong') })).status).toBe(401);
    const response = await fetch(`${base}/admin/api/failures`, { headers: basic('admin', 'correct-horse') });
    expect(response.status).toBe(200);
    expect(await response.json()).toHaveProperty('failures');
  });
});

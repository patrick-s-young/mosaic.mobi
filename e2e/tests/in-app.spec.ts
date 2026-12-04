import { expect, test } from '@playwright/test';
import { setUpVisitor } from '../helpers';

// Apps that open links in their own built-in browser get a page asking to
// open Mosaic in the phone's browser instead of the editor.
const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/127.0.6533.103 Mobile Safari/537.36';

const APPS = [
  { name: 'Instagram', userAgent: `${IOS} Instagram 341.0.0.33.98 (iPhone15,2; iOS 17_5; en_US; en; scale=3.00; 1179x2556; 626541547)`, menu: '⋯', choose: 'Open in external browser', browser: 'Safari' },
  { name: 'Facebook', userAgent: `${IOS} [FBAN/FBIOS;FBAV/476.0.0.47.104;FBBV/637453712;FBDV/iPhone15,2;FBMD/iPhone;FBSN/iOS;FBSV/17.5]`, menu: '⋯', choose: 'Open in external browser', browser: 'Safari' },
  { name: 'TikTok', userAgent: `${ANDROID} trill_2023506030 JsSdk/1.0 NetType/WIFI Channel/googleplay AppName/trill app_version/35.6.3 BytedanceWebview/d8a21c6`, menu: '⋮', choose: 'Open in browser', browser: 'Chrome' },
  { name: 'Snapchat', userAgent: `${IOS} Snapchat/13.2.0.42 (like Safari/8618.2.12.10.9, panda)`, menu: '⋯', choose: 'Open in browser', browser: 'Safari' }
];

for (const app of APPS) {
  test.describe(`in ${app.name}'s built-in browser`, () => {
    test.use({ userAgent: app.userAgent });

    test('asks to open Mosaic in the phone\'s browser, and copies the link', async ({ page, context }) => {
      await setUpVisitor(context);
      await context.grantPermissions(['clipboard-read', 'clipboard-write']);
      await page.goto('/?from=test');

      await expect(page.getByRole('heading', { name: 'Open Mosaic in your browser' })).toBeVisible();
      await expect(page.getByText(`in ${app.name}’s built-in browser`)).toBeVisible();
      const steps = page.getByRole('listitem');
      await expect(steps.nth(0)).toHaveText(`Tap ${app.menu} at the top right`);
      await expect(steps.nth(1)).toHaveText(`Choose ${app.choose}`);
      await expect(page.getByText(`paste it into ${app.browser}`)).toBeVisible();
      // the editor isn't loaded behind it
      await expect(page.getByRole('navigation', { name: 'Steps' })).toHaveCount(0);

      await page.getByRole('button', { name: 'Copy link' }).click();
      await expect(page.getByRole('button', { name: 'Link copied' })).toBeVisible();
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(page.url());
    });
  });
}

test.describe('where the clipboard API is blocked', () => {
  test.use({ userAgent: APPS[0].userAgent });

  test('copies the link the old way', async ({ page, context }) => {
    await setUpVisitor(context);
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.addInitScript(() => {
      navigator.clipboard.writeText = () => Promise.reject(new DOMException('blocked', 'NotAllowedError'));
    });
    await page.goto('/');
    await page.getByRole('button', { name: 'Copy link' }).click();
    await expect(page.getByRole('button', { name: 'Link copied' })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(page.url());
  });
});

test('the phone\'s own browser goes straight to the editor', async ({ page, context }) => {
  await setUpVisitor(context);
  await page.goto('/');
  await expect(page.getByRole('navigation', { name: 'Steps' })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole('heading', { name: 'Open Mosaic in your browser' })).toHaveCount(0);
});

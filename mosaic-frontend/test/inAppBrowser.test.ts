import { describe, expect, it } from 'vitest';
import { inAppBrowserName } from '@/inAppBrowser';

const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A.240805.005; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/127.0.6533.103 Mobile Safari/537.36';

// user agents as each app's built-in browser sends them
const IN_APP: [string, string][] = [
  ['Instagram', `${IOS} Instagram 341.0.0.33.98 (iPhone15,2; iOS 17_5; en_US; en; scale=3.00; 1179x2556; 626541547)`],
  ['Instagram', `${ANDROID} Instagram 341.0.0.45.100 Android (34/14; 420dpi; 1080x2400; Google; Pixel 8; shiba; tensor; en_US; 627400398)`],
  ['Facebook', `${IOS} [FBAN/FBIOS;FBAV/476.0.0.47.104;FBBV/637453712;FBDV/iPhone15,2;FBMD/iPhone;FBSN/iOS;FBSV/17.5;FBSS/3;FBID/phone;FBLC/en_US;FBOP/5;FBRV/639082512]`],
  ['Facebook', `${ANDROID} [FB_IAB/FB4A;FBAV/477.0.0.49.82;]`],
  ['Messenger', `${IOS} [FBAN/MessengerForiOS;FBAV/470.0.0.37.109;FBBV/628815580;FBDV/iPhone15,2;FBMD/iPhone;FBSN/iOS;FBSV/17.5;FBSS/3;FBCR/;FBID/phone;FBLC/en_US;FBOP/5]`],
  ['Messenger', `${ANDROID} [FB_IAB/MESSENGER;FBAV/470.0.0.18.109;]`],
  ['TikTok', `${IOS} musical_ly_35.6.0 JsSdk/2.0 NetType/WIFI Channel/App Store ByteLocale/en Region/US isDarkMode/0 WKWebView/1 RevealType/Dialog BytedanceWebview/d8a21c6`],
  ['TikTok', `${ANDROID} trill_2023506030 JsSdk/1.0 NetType/WIFI Channel/googleplay AppName/trill app_version/35.6.3 ByteLocale/en ByteFullLocale/en Region/US BytedanceWebview/d8a21c6`],
  ['TikTok', `${ANDROID} musical_ly_2023506030 JsSdk/1.0 NetType/WIFI Channel/googleplay AppName/musical_ly app_version/35.6.3 ByteLocale/en Region/US`],
  ['Snapchat', `${IOS} Snapchat/13.2.0.42 (like Safari/8618.2.12.10.9, panda)`],
  ['Snapchat', `${ANDROID} Snapchat/13.2.0.41 (Pixel 8; Android 14#11536823#34; gzip)`]
];

// the phone's own browsers, which must never get the prompt
const BROWSERS: [string, string][] = [
  ['Safari', 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'],
  ['Chrome on iPhone', 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/127.0.6533.107 Mobile/15E148 Safari/604.1'],
  ['Chrome on Android', 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Mobile Safari/537.36'],
  ['Samsung Internet', 'Mozilla/5.0 (Linux; Android 14; SAMSUNG SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36'],
  ['Firefox on Android', 'Mozilla/5.0 (Android 14; Mobile; rv:129.0) Gecko/129.0 Firefox/129.0'],
  ['desktop Chrome', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36']
];

describe('inAppBrowserName', () => {
  it.each(IN_APP)('knows %s', (name, userAgent) => {
    expect(inAppBrowserName(userAgent)).toBe(name);
  });

  it.each(BROWSERS)('leaves %s alone', (_label, userAgent) => {
    expect(inAppBrowserName(userAgent)).toBeNull();
  });
});

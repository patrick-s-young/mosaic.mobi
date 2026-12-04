// Apps that open links in their own built-in browser, where choosing a video
// and saving the finished one don't work reliably, so the app asks to be
// opened in the phone's browser instead. Each is known by the token it adds
// to the user agent. Instagram and Messenger come before Facebook, whose
// tokens they can carry too.
const IN_APP_BROWSERS: { name: string; pattern: RegExp }[] = [
  { name: 'Instagram', pattern: /\bInstagram\b/ },
  { name: 'Messenger', pattern: /MessengerForiOS|FB_IAB\/MESSENGER|\bMessengerLite/ },
  { name: 'Facebook', pattern: /\bFBAN\/|\bFBAV\/|\bFB_IAB\// },
  // TikTok's apps go by musical_ly and trill (by region) and use ByteDance's webview
  { name: 'TikTok', pattern: /\bmusical_ly|\bBytedanceWebview\b|\bTikTok\b|\btrill_\d/ },
  { name: 'Snapchat', pattern: /\bSnapchat\b/ }
];

// the app whose built-in browser this is, or null for a normal browser
export const inAppBrowserName = (userAgent: string): string | null =>
  IN_APP_BROWSERS.find(({ pattern }) => pattern.test(userAgent))?.name ?? null;

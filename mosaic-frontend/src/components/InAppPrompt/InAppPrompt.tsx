import { useState } from 'react';
import './inAppPrompt.scss';

interface InAppPromptProps {
  appName: string;
  isAndroid: boolean;
}

// what the menu item is called, where we know it
const OPEN_LABEL: { [appName: string]: string } = {
  Instagram: 'Open in external browser',
  Facebook: 'Open in external browser',
  Messenger: 'Open in external browser'
};

// copies with the clipboard API where the built-in browser allows it, and
// otherwise the old way, from a selected text field
const copyText = async (text: string): Promise<boolean> => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const field = document.createElement('textarea');
    field.value = text;
    field.setAttribute('readonly', '');
    field.style.position = 'fixed';
    field.style.opacity = '0';
    document.body.appendChild(field);
    field.select();
    field.setSelectionRange(0, text.length);
    let copied = false;
    try {
      copied = document.execCommand('copy');
    } catch {
      copied = false;
    }
    field.remove();
    return copied;
  }
};

const InAppPrompt: React.FC<InAppPromptProps> = ({ appName, isAndroid }) => {
  const [copy, setCopy] = useState<'idle' | 'copied' | 'failed'>('idle');
  const link = window.location.href;
  const menu = isAndroid ? '⋮' : '⋯';
  const openLabel = OPEN_LABEL[appName] ?? 'Open in browser';

  const copyLink = async () => {
    setCopy((await copyText(link)) ? 'copied' : 'failed');
  };

  return (
    <main className="inAppPrompt">
      <div className="inAppPrompt__pointer" aria-hidden="true">
        <span className="inAppPrompt__menu">{menu}</span>
        <span className="inAppPrompt__arrow">↑</span>
      </div>
      <h1 className="inAppPrompt__headline">Open Mosaic in your browser</h1>
      <p className="inAppPrompt__reason">
        Uploading and saving videos doesn&rsquo;t work reliably in {appName}&rsquo;s built-in browser.
      </p>
      <ol className="inAppPrompt__steps">
        <li>Tap <span className="inAppPrompt__key">{menu}</span> at the top right</li>
        <li>Choose <strong>{openLabel}</strong></li>
      </ol>
      <p className="inAppPrompt__note">
        It may say Open in {isAndroid ? 'Chrome' : 'Safari'} instead.
      </p>
      <div className="inAppPrompt__copy">
        <p>Or copy the link and paste it into {isAndroid ? 'Chrome' : 'Safari'}:</p>
        <p className="inAppPrompt__link">{link}</p>
        <button type="button" className="inAppPrompt__button" onClick={copyLink}>
          {copy === 'copied' ? 'Link copied' : 'Copy link'}
        </button>
        <p className="inAppPrompt__status" role="status">
          {copy === 'failed' ? 'Couldn’t copy here. Press and hold the link above to copy it.' : ''}
        </p>
      </div>
    </main>
  );
};

export default InAppPrompt;

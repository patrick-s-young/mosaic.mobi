import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Provider } from 'react-redux';
import { Globals } from 'react-spring';
import store from '@store/store';
import App from './App';

// people who ask their device for less motion get the sheets and prompts
// without the sliding; the tile animation is the video itself, so it stays
if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
  Globals.assign({ skipAnimation: true });
}

createRoot(document.getElementById('root')!).render(
<StrictMode>
      <Provider store={store}>
        <App />
      </Provider>
  </StrictMode>
)

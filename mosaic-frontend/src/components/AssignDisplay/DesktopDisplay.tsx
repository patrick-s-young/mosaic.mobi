import { useEffect, useState } from 'react';
import { logEvent, AnalyticsEvent } from '@analytics/analytics';
import iPhone_XR from '@assets/device-preview/iPhone_XR_mock_414x712.png';
import { DesktopDisplayProps } from '@interfaces/DesktopDisplayProps';
import './desktopDisplay.scss';

// the phone mockup image, and the space kept above and below it
const DEVICE_HEIGHT = 1000;
const PAGE_PADDING = 40;

// scales the mockup down so the whole phone fits in the window; it's 1000px tall
const fitScale = () => Math.min(1, (window.innerHeight - PAGE_PADDING) / DEVICE_HEIGHT);

const DesktopDisplay: React.FC<DesktopDisplayProps> = ({ children }) => {
  const [scale, setScale] = useState(fitScale);

  useEffect(() => {
    logEvent(AnalyticsEvent.VIEW_DESKTOP);
    const onResize = () => setScale(fitScale());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  return (
    <div className='desktopDisplay'>
      <div className='desktopDisplay__leftColumn'>
        <span className='desktopDisplay__title'>Mosaic</span>
        <span className='desktopDisplay__tag desktopDisplay__tag--bold'>Awesome Video Edits</span>
        <span className='desktopDisplay__tag'>No Download Required</span>
      </div>

      <div className='desktopDisplay__middleColumn' style={{ height: DEVICE_HEIGHT * scale }}>
        <div className='desktopDisplay__device' style={{ transform: `scale(${scale})` }}>
          <img src={iPhone_XR} className='desktopDisplay__deviceImage' id='device-png' alt=''/>
          <div className='desktopDisplay__appContainer'>
            {children}
          </div>
        </div>
      </div>

       <div className='desktopDisplay__rightColumn'>
        <div><a href='https://www.instagram.com/mosaic_video_app/' target='_blank'>Instagram</a></div>
        <div><a href='https://www.linkedin.com/in/patrick-s-young/' target='_blank'>LinkedIn</a></div>
        <div><a href='https://github.com/patrick-s-young/mosaic.mobi' target='_blank'>GitHub</a></div>
      </div>
    </div>
  );
};

export default DesktopDisplay;

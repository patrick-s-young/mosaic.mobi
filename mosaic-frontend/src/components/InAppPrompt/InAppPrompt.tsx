import instagramPrompt from '@/assets/instagram_prompt.jpg';
import { InAppPromptProps } from '@interfaces/InAppPrompt';
import './inAppPrompt.scss';

const InAppPrompt: React.FC<InAppPromptProps> = () => {
  return (
    <div className="inAppPrompt" style={{ width: '100%' }}>
      <img
        className="inAppPrompt__img"
        src={instagramPrompt}
        alt="Open in external browser: tap the three dots at the top right, then choose Open in external browser."
      />
    </div>
  );
};

export default InAppPrompt;

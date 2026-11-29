import React from 'react';
import { MosaicSelectorButtonProps } from '@interfaces/MosaicSelectorButtonProps';
import mosaicIcons from './mosaicSelectorButton.icons';
import './mosaicSelectorButton.scss';


const MosaicSelectorButton: React.FC<MosaicSelectorButtonProps> = ({ numTiles, isSelected = false, onClick }) => {
  const buttonClass = isSelected
    ? 'mosaicSelectorButton mosaicSelectorButton--selected'
    : 'mosaicSelectorButton';

  return (
    <button
      className={buttonClass}
      onClick={() => onClick(numTiles)}
      aria-label={`${numTiles} tiles`}
      aria-pressed={isSelected}
      title={`${numTiles} tiles`}
    >
      <span className='mosaicSelectorButton__icon' aria-hidden='true'>
        {React.createElement(mosaicIcons[numTiles])}
      </span>
    </button>
  );
};

export default MosaicSelectorButton;

import type { NumTiles } from '@typescript/types';
export interface MosaicSelectorButtonProps {
  numTiles: NumTiles;
  isSelected: boolean;
  onClick: (newNumTiles: NumTiles) => void;
}
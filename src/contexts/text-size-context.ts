import { createContext, useContext } from 'react';
import { TEXT_SIZES, type TextSize } from '../lib/text-size';

export const TextSizeContext = createContext({
  size: TEXT_SIZES[0] as TextSize,
  selectSize: (_size: TextSize) => {},
});

export function useTextSize() {
  return useContext(TextSizeContext);
}

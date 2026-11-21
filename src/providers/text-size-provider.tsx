import { useEffect, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';
import { FontLanguage } from 'tamagui';
import { TextSizeContext } from '../contexts/text-size-context';
import { TEXT_SIZES, type TextSize } from '../lib/text-size';
import { offlineStorage } from '../services/offline-storage';

const key = 'text-size';

export function TextSizeProvider({ children }: { children: ReactNode }) {
  const [size, setSize] = useState<TextSize>(() => {
    const storedSize = offlineStorage.read(key);
    return TEXT_SIZES.find(({ value }) => value === storedSize) ?? TEXT_SIZES[0];
  });
  const variant = size.value === 'normal' ? 'default' : size.value;

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const classes = [`t_lang-body-${variant}`, `t_lang-heading-${variant}`];
    // Keep dialogs and other portals under the same font rules.
    document.body.classList.add(...classes);
    return () => document.body.classList.remove(...classes);
  }, [variant]);

  function selectSize(option: TextSize) {
    setSize(option);
    offlineStorage.write(key, option.value);
  }

  return (
    <TextSizeContext.Provider value={{ size, selectSize }}>
      {Platform.OS === 'web' ? (
        children
      ) : (
        <FontLanguage body={variant} heading={variant}>
          {children}
        </FontLanguage>
      )}
    </TextSizeContext.Provider>
  );
}

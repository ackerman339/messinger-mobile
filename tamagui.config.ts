import { defaultConfig } from '@tamagui/config/v5';
import { createFont, createTamagui, getVariableValue } from 'tamagui';
import { TEXT_SIZES } from './src/lib/text-size';

type AppFont = (typeof defaultConfig.fonts)['body' | 'heading'];

function scaleFont(font: AppFont, scale: number) {
  function scaleMetrics<K extends string>(metrics: Record<K, unknown>) {
    return Object.fromEntries(
      Object.entries(metrics).map(([key, value]) => [
        key,
        Math.round(Number(getVariableValue(value)) * scale),
      ]),
    ) as Record<K, number>;
  }

  return createFont({
    ...font,
    size: scaleMetrics(font.size),
    lineHeight: scaleMetrics(font.lineHeight),
  });
}

const [, medium, large, extraLarge] = TEXT_SIZES;
const { body, heading } = defaultConfig.fonts;

const config = createTamagui({
  ...defaultConfig,
  fonts: {
    body,
    heading,
    body_medium: scaleFont(body, medium.scale),
    heading_medium: scaleFont(heading, medium.scale),
    body_large: scaleFont(body, large.scale),
    heading_large: scaleFont(heading, large.scale),
    'body_extra-large': scaleFont(body, extraLarge.scale),
    'heading_extra-large': scaleFont(heading, extraLarge.scale),
  },

  tokens: {
    ...defaultConfig.tokens,

    color: {
      accent: '#54a9eb',
      accentHover: '#4a99d6',

      bgApp: '#ffffff',
      bgSidebar: '#ffffff',
      bgChat: '#e6ebee',

      bgBubbleOwn: '#effdde',
      bgBubbleOther: '#ffffff',

      border: '#e5e7eb',

      textPrimary: '#000000',
      textSecondary: '#707579',

      online: '#4fae4e',
    },
  },
});

export type AppConfig = typeof config;
export default config;

declare module 'tamagui' {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface TamaguiCustomConfig extends AppConfig {}
}

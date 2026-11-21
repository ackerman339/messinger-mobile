export const TEXT_SIZES = [
  { value: 'normal', label: 'Normal', scale: 1 },
  { value: 'medium', label: 'Mediano', scale: 1.125 },
  { value: 'large', label: 'Grande', scale: 1.25 },
  { value: 'extra-large', label: 'Extra grande', scale: 1.5 },
] as const;

export type TextSize = (typeof TEXT_SIZES)[number];

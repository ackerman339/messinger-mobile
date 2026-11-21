import { Text, type TextProps } from 'react-native';
import { useTextSize } from '../contexts/text-size-context';

export function ScaledText({
  fontSize = 14,
  lineHeight,
  style,
  ...props
}: TextProps & { fontSize?: number; lineHeight?: number }) {
  const { size } = useTextSize();
  return (
    <Text
      {...props}
      style={[
        style,
        {
          fontSize: fontSize * size.scale,
          lineHeight: lineHeight && lineHeight * size.scale,
        },
      ]}
    />
  );
}

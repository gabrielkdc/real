import React, { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, type ViewStyle } from 'react-native';
import type { PadColorToken } from '../theme/tokens';

interface ColorPadProps {
  readonly index: number;
  readonly colors: PadColorToken;
  readonly isNeon: boolean;
  readonly isLit: boolean;
  readonly onPress: (index: number) => void;
}

export const ColorPad = React.memo(function ColorPad({
  index,
  colors,
  isNeon,
  isLit,
  onPress,
}: ColorPadProps) {
  const scaleAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    Animated.spring(scaleAnim, {
      toValue: isLit ? 0.95 : 1,
      useNativeDriver: true,
      speed: 32,
      bounciness: 6,
    }).start();
  }, [isLit, scaleAnim]);

  const shadowStyle: ViewStyle = isNeon
    ? {
        shadowColor: colors.base,
        shadowOpacity: isLit ? 0.85 : 0.45,
        shadowRadius: isLit ? 20 : 12,
        shadowOffset: { width: 0, height: 0 },
        elevation: isLit ? 12 : 6,
      }
    : {
        shadowColor: '#000000',
        shadowOpacity: isLit ? 0.22 : 0.12,
        shadowRadius: isLit ? 14 : 10,
        shadowOffset: { width: 0, height: 6 },
        elevation: isLit ? 8 : 4,
      };

  return (
    <Animated.View
      style={[
        styles.wrapper,
        { transform: [{ scale: scaleAnim }] },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Color ${index + 1}`}
        onPress={() => onPress(index)}
        style={[
          styles.pad,
          shadowStyle,
          {
            backgroundColor: isLit ? colors.active : colors.base,
            borderColor: isLit ? 'rgba(255,255,255,0.45)' : 'transparent',
          },
        ]}
      />
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  wrapper: {
    width: '47.5%',
    aspectRatio: 1,
  },
  pad: {
    flex: 1,
    borderRadius: 26,
    borderWidth: 2,
  },
});

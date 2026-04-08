import React from 'react';
import { TouchableOpacity, Text, TouchableOpacityProps, StyleSheet } from 'react-native';
import { colors } from '../theme/colors';
import { typography } from '../theme/typography';
import { globalStyles } from '../theme/globalStyles';

interface PrimaryButtonProps extends TouchableOpacityProps {
  title: string;
  variant?: 'solid' | 'outline';
}

export function PrimaryButton({ title, variant = 'solid', style, ...props }: PrimaryButtonProps) {
  const isSolid = variant === 'solid';
  const buttonStyle = isSolid ? globalStyles.button : globalStyles.buttonOutline;
  
  return (
    <TouchableOpacity 
      style={[buttonStyle, style]} 
      activeOpacity={0.8}
      {...props}
    >
      <Text 
        style={[
          typography.buttonText, 
          !isSolid && { color: colors.primary.main }
        ]}
      >
        {title}
      </Text>
    </TouchableOpacity>
  );
}

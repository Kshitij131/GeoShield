import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme/colors';
import { typography } from '../theme/typography';
import { spacing } from '../theme/spacing';
import { globalStyles } from '../theme/globalStyles';

interface PrivacyStatusCardProps {
  isActive: boolean;
}

export function PrivacyStatusCard({ isActive }: PrivacyStatusCardProps) {
  const statusColor = isActive ? colors.semantic.success : colors.semantic.warning;
  const iconName = isActive ? 'shield-checkmark' : 'location';
  const title = isActive ? 'Protected Location Active' : 'Exact Location Active';
  const subtitle = isActive 
    ? 'Your location is being protected automatically'
    : 'Your exact location is visible to apps';

  return (
    <View style={[globalStyles.card, styles.container]}>
      <View style={[styles.iconContainer, { backgroundColor: `${statusColor}20` }]}>
        <Ionicons name={iconName} size={28} color={statusColor} />
      </View>
      <View style={styles.textContainer}>
        <Text style={[typography.body, styles.title, { color: statusColor }]}>{title}</Text>
        <Text style={typography.bodySecondary}>{subtitle}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.l,
  },
  iconContainer: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.m,
  },
  textContainer: {
    flex: 1,
  },
  title: {
    fontWeight: '600',
    marginBottom: spacing.xs,
  },
});

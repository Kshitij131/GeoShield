import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme/colors';
import { typography } from '../theme/typography';
import { spacing } from '../theme/spacing';

export interface ActivityLogItemProps {
  appName: string;
  iconName?: string; // e.g., 'car', 'fast-food'
  timestamp: string;
  isProtected: boolean;
}

export function ActivityLogItem({ appName, iconName = 'apps', timestamp, isProtected }: ActivityLogItemProps) {
  const statusColor = isProtected ? colors.semantic.success : colors.semantic.warning;
  const statusText = isProtected ? 'Protected' : 'Exact';
  const iconColor = isProtected ? colors.primary.main : colors.semantic.warning;

  return (
    <View style={styles.container}>
      <View style={styles.appIconWrapper}>
        <Ionicons name={iconName as any} size={24} color={iconColor} />
      </View>
      
      <View style={styles.content}>
        <Text style={[typography.body, { fontWeight: '600' }]}>{appName}</Text>
        <Text style={typography.caption}>{timestamp}</Text>
      </View>
      
      <View style={[styles.statusBadge, { backgroundColor: `${statusColor}15` }]}>
        <Text style={[typography.caption, { color: statusColor, fontWeight: '600' }]}>
          {statusText}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.m,
    paddingHorizontal: spacing.l,
    borderBottomWidth: 1,
    borderBottomColor: colors.neutral.border,
    backgroundColor: colors.neutral.surface,
  },
  appIconWrapper: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: colors.neutral.background,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: spacing.m,
  },
  content: {
    flex: 1,
  },
  statusBadge: {
    paddingHorizontal: spacing.s,
    paddingVertical: 4,
    borderRadius: 6,
  },
});

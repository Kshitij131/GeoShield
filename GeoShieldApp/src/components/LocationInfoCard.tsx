import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { colors } from '../theme/colors';
import { typography } from '../theme/typography';
import { spacing } from '../theme/spacing';
import { globalStyles } from '../theme/globalStyles';

interface LocationInfoCardProps {
  realLocation: { lat: number; lng: number } | null;
  protectedLocation: { lat: number; lng: number } | null;
}

export function LocationInfoCard({ realLocation, protectedLocation }: LocationInfoCardProps) {
  return (
    <View style={[globalStyles.card, styles.container]}>
      <View style={styles.column}>
        <Text style={styles.label}>Real Location</Text>
        <Text style={typography.body}>
          {realLocation ? `${realLocation.lat.toFixed(4)}, ${realLocation.lng.toFixed(4)}` : 'Loading...'}
        </Text>
      </View>
      
      <View style={styles.divider} />
      
      <View style={styles.column}>
        <Text style={styles.label}>Protected Location</Text>
        <Text style={[typography.body, { color: colors.semantic.success, fontWeight: '500' }]}>
          {protectedLocation ? `${protectedLocation.lat.toFixed(4)}, ${protectedLocation.lng.toFixed(4)}` : 'Loading...'}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: spacing.l,
  },
  column: {
    flex: 1,
  },
  label: {
    ...typography.caption,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: spacing.xs,
  },
  divider: {
    width: 1,
    backgroundColor: colors.neutral.border,
    marginHorizontal: spacing.m,
  },
});

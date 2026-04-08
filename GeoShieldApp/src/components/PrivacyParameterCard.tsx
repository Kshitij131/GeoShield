import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme/colors';
import { typography } from '../theme/typography';
import { spacing } from '../theme/spacing';
import { globalStyles } from '../theme/globalStyles';

interface PrivacyParameterCardProps {
  kValue: number;
  lValue: number;
  epsilon: number;
}

export function PrivacyParameterCard({ kValue, lValue, epsilon }: PrivacyParameterCardProps) {
  return (
    <View style={globalStyles.card}>
      <Text style={[typography.h3, styles.title]}>Privacy Parameters</Text>
      
      <View style={styles.paramRow}>
        <ParameterItem icon="people" label="k-anonymity" value={`k = ${kValue}`} />
        <ParameterItem icon="git-network" label="l-diversity" value={`l = ${lValue}`} />
      </View>
      
      <View style={[styles.paramRow, { marginTop: spacing.m }]}>
        <ParameterItem icon="analytics" label="Laplace Noise" value={`ε = ${epsilon.toFixed(1)}`} />
      </View>
    </View>
  );
}

function ParameterItem({ icon, label, value }: { icon: any, label: string, value: string }) {
  return (
    <View style={styles.itemContainer}>
      <View style={styles.iconWrapper}>
        <Ionicons name={icon} size={20} color={colors.primary.main} />
      </View>
      <View>
        <Text style={typography.caption}>{label}</Text>
        <Text style={[typography.body, styles.valueText]}>{value}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  title: {
    marginBottom: spacing.m,
    fontSize: 18,
  },
  paramRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  itemContainer: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  iconWrapper: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.primary.background,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: spacing.s,
  },
  valueText: {
    fontWeight: '600',
    marginTop: 2,
  },
});

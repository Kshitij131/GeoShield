import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../navigation/RootNavigator';
import { useNavigation } from '@react-navigation/native';
import { colors } from '../theme/colors';
import { typography } from '../theme/typography';
import { spacing } from '../theme/spacing';
import { globalStyles } from '../theme/globalStyles';

type NavigationProp = NativeStackNavigationProp<RootStackParamList, 'Onboarding'>;

export default function OnboardingScreen() {
  const navigation = useNavigation<NavigationProp>();

  return (
    <SafeAreaView style={globalStyles.screenContainer}>
      <View style={styles.content}>
        <View style={styles.header}>
          <View style={styles.iconContainer}>
            <Text style={styles.iconText}>🛡️</Text>
          </View>
          <Text style={[typography.h2, styles.title]}>
            Protect Your Location
          </Text>
          <Text style={[typography.body, styles.subtitle]}>
            GeoShield acts as a middleware between your GPS and the apps you use. We apply noise to your exact location so you stay private without losing functionality.
          </Text>
        </View>

        <View style={styles.featuresList}>
          <FeatureItem icon="📍" title="Exact Location Captured" desc="Only handled locally and temporarily." />
          <FeatureItem icon="🔒" title="Privacy Engine" desc="k-anonymity and l-diversity applied." />
          <FeatureItem icon="🌍" title="Protected Output" desc="Safe location is shared with other apps." />
        </View>

        <TouchableOpacity 
          style={[globalStyles.button, styles.continueButton]}
          onPress={() => navigation.navigate('Permission')}
          activeOpacity={0.8}
        >
          <Text style={typography.buttonText}>Continue</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

function FeatureItem({ icon, title, desc }: { icon: string, title: string, desc: string }) {
  return (
    <View style={styles.featureItem}>
      <View style={styles.featureIconContainer}>
        <Text style={styles.featureIconText}>{icon}</Text>
      </View>
      <View style={styles.featureTextContainer}>
        <Text style={[typography.body, { fontWeight: '600', marginBottom: spacing.xs }]}>{title}</Text>
        <Text style={typography.bodySecondary}>{desc}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    flex: 1,
    paddingHorizontal: spacing.xl,
    justifyContent: 'center',
  },
  header: {
    alignItems: 'center',
    marginBottom: spacing.xxl,
  },
  iconContainer: {
    width: 80,
    height: 80,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.l,
    backgroundColor: colors.neutral.background,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 2,
  },
  iconText: {
    fontSize: 32,
  },
  title: {
    textAlign: 'center',
    marginBottom: spacing.m,
  },
  subtitle: {
    textAlign: 'center',
  },
  featuresList: {
    marginBottom: spacing.xxl,
  },
  featureItem: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.m,
  },
  featureIconContainer: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.m,
    backgroundColor: colors.neutral.background,
  },
  featureIconText: {
    fontSize: 20,
  },
  featureTextContainer: {
    flex: 1,
  },
  continueButton: {
    marginTop: 'auto',
    marginBottom: spacing.xl,
    width: '100%',
  },
});

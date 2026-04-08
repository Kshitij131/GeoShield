import React, { useEffect } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../navigation/RootNavigator';
import { useNavigation } from '@react-navigation/native';
import * as Location from 'expo-location';
import { colors } from '../theme/colors';
import { typography } from '../theme/typography';
import { spacing } from '../theme/spacing';
import { globalStyles } from '../theme/globalStyles';

type NavigationProp = NativeStackNavigationProp<RootStackParamList, 'Splash'>;

export default function SplashScreen() {
  const navigation = useNavigation<NavigationProp>();

  useEffect(() => {
    const checkPermissionAndNavigate = async () => {
      // Small delay for splash screen visibility
      await new Promise(resolve => setTimeout(resolve, 1500));
      
      // Check if location permission is already granted
      const { status } = await Location.getForegroundPermissionsAsync();
      
      if (status === 'granted') {
        // Permission already granted, go directly to Dashboard
        navigation.replace('Dashboard');
      } else {
        // No permission yet, show onboarding
        navigation.replace('Onboarding');
      }
    };

    checkPermissionAndNavigate();
  }, [navigation]);

  return (
    <View style={globalStyles.centerContent}>
      <View style={styles.logoContainer}>
        <Text style={styles.logoText}>G</Text>
      </View>
      <Text style={[typography.h1, { color: colors.neutral.textPrimary }]}>GeoShield</Text>
      <Text style={[typography.body, { color: colors.neutral.textSecondary, marginTop: spacing.s, fontWeight: '500' }]}>Privacy First Location</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  logoContainer: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.l,
    backgroundColor: colors.primary.main,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 10,
    elevation: 8,
  },
  logoText: {
    color: colors.neutral.white,
    fontSize: 36,
    fontWeight: 'bold',
  },
});

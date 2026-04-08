import React from 'react';
import { View, Text, TouchableOpacity, Alert, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../navigation/RootNavigator';
import { useNavigation } from '@react-navigation/native';
import * as Location from 'expo-location';
import { colors } from '../theme/colors';
import { typography } from '../theme/typography';
import { spacing } from '../theme/spacing';
import { globalStyles } from '../theme/globalStyles';

type NavigationProp = NativeStackNavigationProp<RootStackParamList, 'Permission'>;

export default function PermissionScreen() {
  const navigation = useNavigation<NavigationProp>();

  const requestPermission = async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission Denied', 'GeoShield needs location access to protect your privacy.');
        return;
      }
      // Permission granted, navigate to Dashboard
      navigation.replace('Dashboard');
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <SafeAreaView style={globalStyles.screenContainer}>
      <View style={styles.content}>
        <View style={styles.iconContainer}>
          <Text style={styles.iconText}>🗺️</Text>
        </View>
        <Text style={[typography.h2, styles.title]}>
          Location Access
        </Text>
        <Text style={[typography.body, styles.subtitle]}>
          GeoShield needs access to your GPS to protect it. We will never share your exact location without your explicit consent.
        </Text>

        <TouchableOpacity 
          style={[globalStyles.button, { width: '100%', marginBottom: spacing.m }]}
          onPress={requestPermission}
          activeOpacity={0.8}
        >
          <Text style={typography.buttonText}>Allow Location Access</Text>
        </TouchableOpacity>
        
        <TouchableOpacity 
          style={styles.secondaryButton}
          onPress={() => navigation.goBack()}
          activeOpacity={0.7}
        >
          <Text style={[typography.buttonText, { color: colors.neutral.textSecondary }]}>Not Now</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  content: {
    flex: 1,
    paddingHorizontal: spacing.xl,
    justifyContent: 'center',
    alignItems: 'center',
  },
  iconContainer: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xl,
    backgroundColor: colors.neutral.background,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 2,
  },
  iconText: {
    fontSize: 40,
  },
  title: {
    textAlign: 'center',
    marginBottom: spacing.m,
  },
  subtitle: {
    textAlign: 'center',
    marginBottom: spacing.xxl,
    paddingHorizontal: spacing.m,
  },
  secondaryButton: {
    width: '100%',
    paddingVertical: spacing.m,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Platform,
  Alert,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { typography } from '../theme/typography';
import { globalStyles } from '../theme/globalStyles';
import { spacing } from '../theme/spacing';
import { colors } from '../theme/colors';
import MockLocationModule from '../native/MockLocationModule';

type SetupStep = 'developer_options' | 'mock_location_app' | 'ready';

interface StepStatus {
  developerOptionsEnabled: boolean;
  mockLocationAppEnabled: boolean;
  serviceRunning: boolean;
}

export default function MockLocationSetupScreen() {
  const [stepStatus, setStepStatus] = useState<StepStatus>({
    developerOptionsEnabled: false,
    mockLocationAppEnabled: false,
    serviceRunning: false,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const checkStatus = useCallback(async () => {
    if (Platform.OS !== 'android') {
      setIsLoading(false);
      return;
    }

    try {
      const [devOptions, mockApp, running] = await Promise.all([
        MockLocationModule.isDeveloperOptionsEnabled(),
        MockLocationModule.isMockLocationAppEnabled(),
        MockLocationModule.isServiceRunning(),
      ]);

      setStepStatus({
        developerOptionsEnabled: devOptions,
        mockLocationAppEnabled: mockApp,
        serviceRunning: running,
      });
    } catch (error) {
      console.error('Error checking status:', error);
    } finally {
      setIsLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    checkStatus();
  }, [checkStatus]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    checkStatus();
  }, [checkStatus]);

  const handleOpenDeveloperOptions = async () => {
    try {
      await MockLocationModule.openDeveloperOptions();
      // Show guidance alert
      Alert.alert(
        'Select Mock Location App',
        'In Developer Options:\n\n1. Scroll down to find "Select mock location app"\n\n2. Tap it and select "GeoShieldApp"\n\n3. Return to this app and tap "Check Status"',
        [{ text: 'OK' }]
      );
    } catch (error) {
      Alert.alert('Error', 'Failed to open Developer Options');
    }
  };

  const getCurrentStep = (): SetupStep => {
    if (!stepStatus.developerOptionsEnabled) return 'developer_options';
    if (!stepStatus.mockLocationAppEnabled) return 'mock_location_app';
    return 'ready';
  };

  const currentStep = getCurrentStep();
  const isReady = currentStep === 'ready';

  if (Platform.OS !== 'android') {
    return (
      <SafeAreaView style={globalStyles.screenContainer}>
        <View style={styles.centerContainer}>
          <Ionicons name="phone-portrait-outline" size={64} color={colors.neutral.textSecondary} />
          <Text style={[typography.h2, styles.centerText]}>Android Only</Text>
          <Text style={[typography.bodySecondary, styles.centerText]}>
            System-level mock location is only available on Android devices.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  if (isLoading) {
    return (
      <SafeAreaView style={globalStyles.screenContainer}>
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={colors.primary.main} />
          <Text style={[typography.body, { marginTop: spacing.m }]}>Checking setup status...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={globalStyles.screenContainer}>
      <ScrollView
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        <View style={styles.header}>
          <Text style={typography.h1}>Mock Location Setup</Text>
          <Text style={[typography.bodySecondary, { marginTop: spacing.xs }]}>
            Configure system-level location protection
          </Text>
        </View>

        {/* Status Card */}
        <View style={styles.statusCard}>
          <View style={styles.statusHeader}>
            <Ionicons
              name={isReady ? 'checkmark-circle' : 'alert-circle'}
              size={24}
              color={isReady ? colors.semantic.success : colors.semantic.warning}
            />
            <Text style={[typography.h3, { marginLeft: spacing.s }]}>
              {isReady ? 'Ready to Protect' : 'Setup Required'}
            </Text>
          </View>
          <Text style={typography.bodySecondary}>
            {isReady
              ? 'GeoShield is configured to provide system-wide location protection.'
              : 'Complete the steps below to enable protected location for all apps.'}
          </Text>
        </View>

        {/* Setup Steps */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>SETUP STEPS</Text>

          {/* Step 1: Developer Options */}
          <View style={styles.stepCard}>
            <View style={styles.stepHeader}>
              <View style={[
                styles.stepNumber,
                stepStatus.developerOptionsEnabled && styles.stepNumberComplete
              ]}>
                {stepStatus.developerOptionsEnabled ? (
                  <Ionicons name="checkmark" size={16} color={colors.neutral.white} />
                ) : (
                  <Text style={styles.stepNumberText}>1</Text>
                )}
              </View>
              <View style={styles.stepContent}>
                <Text style={typography.body}>Enable Developer Options</Text>
                <Text style={typography.caption}>
                  {stepStatus.developerOptionsEnabled
                    ? 'Developer Options is enabled'
                    : 'Required for mock location access'}
                </Text>
              </View>
            </View>
            
            {!stepStatus.developerOptionsEnabled && (
              <View style={styles.stepInstructions}>
                <Text style={styles.instructionText}>
                  1. Go to Settings {'>'} About Phone
                </Text>
                <Text style={styles.instructionText}>
                  2. Tap "Build Number" 7 times
                </Text>
                <Text style={styles.instructionText}>
                  3. Developer Options will appear in Settings
                </Text>
              </View>
            )}
          </View>

          {/* Step 2: Mock Location App */}
          <View style={styles.stepCard}>
            <View style={styles.stepHeader}>
              <View style={[
                styles.stepNumber,
                stepStatus.mockLocationAppEnabled && styles.stepNumberComplete,
                !stepStatus.developerOptionsEnabled && styles.stepNumberDisabled
              ]}>
                {stepStatus.mockLocationAppEnabled ? (
                  <Ionicons name="checkmark" size={16} color={colors.neutral.white} />
                ) : (
                  <Text style={[
                    styles.stepNumberText,
                    !stepStatus.developerOptionsEnabled && styles.stepNumberTextDisabled
                  ]}>2</Text>
                )}
              </View>
              <View style={styles.stepContent}>
                <Text style={[
                  typography.body,
                  !stepStatus.developerOptionsEnabled && { color: colors.neutral.textSecondary }
                ]}>Select GeoShield as Mock Location App</Text>
                <Text style={typography.caption}>
                  {stepStatus.mockLocationAppEnabled
                    ? 'GeoShield is set as mock location provider'
                    : 'Allows GeoShield to provide location to other apps'}
                </Text>
              </View>
            </View>

            {stepStatus.developerOptionsEnabled && !stepStatus.mockLocationAppEnabled && (
              <>
                <View style={styles.stepInstructions}>
                  <Text style={styles.instructionText}>
                    1. Open Developer Options
                  </Text>
                  <Text style={styles.instructionText}>
                    2. Find "Select mock location app"
                  </Text>
                  <Text style={styles.instructionText}>
                    3. Select "GeoShieldApp"
                  </Text>
                </View>

                <TouchableOpacity
                  style={styles.actionButton}
                  onPress={handleOpenDeveloperOptions}
                >
                  <Ionicons name="settings-outline" size={20} color={colors.neutral.white} />
                  <Text style={styles.actionButtonText}>Open Developer Options</Text>
                </TouchableOpacity>
              </>
            )}
          </View>

          {/* Step 3: Ready */}
          <View style={styles.stepCard}>
            <View style={styles.stepHeader}>
              <View style={[
                styles.stepNumber,
                isReady && styles.stepNumberComplete,
                !isReady && styles.stepNumberDisabled
              ]}>
                {isReady ? (
                  <Ionicons name="checkmark" size={16} color={colors.neutral.white} />
                ) : (
                  <Text style={[
                    styles.stepNumberText,
                    !isReady && styles.stepNumberTextDisabled
                  ]}>3</Text>
                )}
              </View>
              <View style={styles.stepContent}>
                <Text style={[
                  typography.body,
                  !isReady && { color: colors.neutral.textSecondary }
                ]}>Start Protection</Text>
                <Text style={typography.caption}>
                  {stepStatus.serviceRunning
                    ? 'Protection is currently active'
                    : 'Enable protection from the Dashboard'}
                </Text>
              </View>
            </View>
          </View>
        </View>

        {/* Refresh Button */}
        <TouchableOpacity style={styles.refreshButton} onPress={onRefresh}>
          <Ionicons name="refresh" size={20} color={colors.primary.main} />
          <Text style={styles.refreshButtonText}>Check Status</Text>
        </TouchableOpacity>

        {/* Info Section */}
        <View style={styles.infoSection}>
          <Ionicons name="information-circle" size={20} color={colors.semantic.info} />
          <Text style={styles.infoText}>
            Once configured, GeoShield can provide protected location to all apps including Google Maps, Uber, and other location-based services.
          </Text>
        </View>

        {/* Warning Section */}
        <View style={styles.warningSection}>
          <Ionicons name="warning" size={20} color={colors.semantic.warning} />
          <Text style={styles.warningText}>
            Some apps may detect mock locations. This feature is intended for privacy protection and academic demonstration purposes.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: spacing.l,
    paddingTop: spacing.xl,
    paddingBottom: spacing.l,
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
  },
  centerText: {
    textAlign: 'center',
    marginTop: spacing.m,
  },
  statusCard: {
    marginHorizontal: spacing.l,
    marginBottom: spacing.l,
    padding: spacing.l,
    backgroundColor: colors.neutral.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.neutral.border,
  },
  statusHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.s,
  },
  section: {
    marginBottom: spacing.l,
  },
  sectionTitle: {
    ...typography.caption,
    paddingHorizontal: spacing.l,
    paddingBottom: spacing.s,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  stepCard: {
    marginHorizontal: spacing.l,
    marginBottom: spacing.m,
    padding: spacing.l,
    backgroundColor: colors.neutral.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.neutral.border,
  },
  stepHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  stepNumber: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.neutral.border,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: spacing.m,
  },
  stepNumberComplete: {
    backgroundColor: colors.semantic.success,
  },
  stepNumberDisabled: {
    backgroundColor: colors.neutral.border,
    opacity: 0.5,
  },
  stepNumberText: {
    ...typography.body,
    color: colors.neutral.white,
    fontSize: 14,
    fontWeight: '600',
  },
  stepNumberTextDisabled: {
    color: colors.neutral.textSecondary,
  },
  stepContent: {
    flex: 1,
  },
  stepInstructions: {
    marginTop: spacing.m,
    paddingTop: spacing.m,
    borderTopWidth: 1,
    borderTopColor: colors.neutral.border,
  },
  instructionText: {
    ...typography.caption,
    marginBottom: spacing.xs,
    color: colors.neutral.textSecondary,
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary.main,
    paddingVertical: spacing.m,
    paddingHorizontal: spacing.l,
    borderRadius: 10,
    marginTop: spacing.m,
  },
  actionButtonText: {
    ...typography.body,
    color: colors.neutral.white,
    fontWeight: '600',
    marginLeft: spacing.s,
  },
  refreshButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.m,
    marginHorizontal: spacing.l,
    marginBottom: spacing.l,
    borderWidth: 1,
    borderColor: colors.primary.main,
    borderRadius: 10,
  },
  refreshButtonText: {
    ...typography.body,
    color: colors.primary.main,
    marginLeft: spacing.s,
  },
  infoSection: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginHorizontal: spacing.l,
    marginBottom: spacing.m,
    padding: spacing.m,
    backgroundColor: colors.semantic.info + '15',
    borderRadius: 10,
  },
  infoText: {
    ...typography.caption,
    flex: 1,
    marginLeft: spacing.s,
    color: colors.semantic.info,
  },
  warningSection: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginHorizontal: spacing.l,
    marginBottom: spacing.xl,
    padding: spacing.m,
    backgroundColor: colors.semantic.warning + '15',
    borderRadius: 10,
  },
  warningText: {
    ...typography.caption,
    flex: 1,
    marginLeft: spacing.s,
    color: colors.semantic.warning,
  },
});

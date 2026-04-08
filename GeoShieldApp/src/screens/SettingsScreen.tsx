import React, { useState, useEffect } from 'react';
import { View, Text, Switch, StyleSheet, ScrollView, TouchableOpacity, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { typography } from '../theme/typography';
import { globalStyles } from '../theme/globalStyles';
import { spacing } from '../theme/spacing';
import { colors } from '../theme/colors';
import { RootStackParamList } from '../navigation/RootNavigator';
import MockLocationModule from '../native/MockLocationModule';

type NavigationProp = NativeStackNavigationProp<RootStackParamList>;

export default function SettingsScreen() {
  const navigation = useNavigation<NavigationProp>();
  const [logsEnabled, setLogsEnabled] = useState(true);
  const [mockLocationReady, setMockLocationReady] = useState(false);

  useEffect(() => {
    const checkMockLocationStatus = async () => {
      if (Platform.OS === 'android') {
        try {
          const isEnabled = await MockLocationModule.isMockLocationAppEnabled();
          setMockLocationReady(isEnabled);
        } catch (error) {
          console.log('Error checking mock location status:', error);
        }
      }
    };
    
    checkMockLocationStatus();
  }, []);

  return (
    <SafeAreaView style={globalStyles.screenContainer}>
      <ScrollView>
        <View style={styles.header}>
          <Text style={typography.h1}>Settings</Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>PREFERENCES</Text>
          
          <View style={styles.row}>
            <View style={styles.rowIcon}>
              <Ionicons name="cloud-done" size={20} color={colors.primary.main} />
            </View>
            <View style={styles.rowContent}>
              <Text style={typography.body}>Backend Connection</Text>
              <Text style={typography.caption}>Connected to Privacy Server</Text>
            </View>
            <Text style={[typography.body, { color: colors.semantic.success, fontWeight: '600' }]}>Active</Text>
          </View>

          <View style={styles.divider} />

          <View style={styles.row}>
            <View style={styles.rowIcon}>
              <Ionicons name="document-text" size={20} color={colors.primary.main} />
            </View>
            <View style={styles.rowContent}>
              <Text style={typography.body}>Privacy Logs</Text>
              <Text style={typography.caption}>Record apps requesting location</Text>
            </View>
            <Switch
              value={logsEnabled}
              onValueChange={setLogsEnabled}
              trackColor={{ false: colors.neutral.border, true: colors.semantic.success }}
            />
          </View>
        </View>

        {/* Mock Location Section - Android Only */}
        {Platform.OS === 'android' && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>SYSTEM INTEGRATION</Text>
            
            <TouchableOpacity 
              style={styles.row}
              onPress={() => navigation.navigate('MockLocationSetup')}
            >
              <View style={[styles.rowIcon, { backgroundColor: colors.semantic.info + '20' }]}>
                <Ionicons name="navigate" size={20} color={colors.semantic.info} />
              </View>
              <View style={styles.rowContent}>
                <Text style={typography.body}>Mock Location Setup</Text>
                <Text style={typography.caption}>
                  {mockLocationReady 
                    ? 'Configured - Ready for system-wide protection' 
                    : 'Configure to protect location in all apps'}
                </Text>
              </View>
              <View style={styles.rowRight}>
                {mockLocationReady && (
                  <View style={styles.readyBadge}>
                    <Text style={styles.readyBadgeText}>Ready</Text>
                  </View>
                )}
                <Ionicons name="chevron-forward" size={20} color={colors.neutral.border} />
              </View>
            </TouchableOpacity>

            <View style={styles.divider} />

            <View style={styles.infoRow}>
              <Ionicons name="information-circle-outline" size={16} color={colors.neutral.textSecondary} />
              <Text style={styles.infoText}>
                Mock location allows GeoShield to provide protected coordinates to other apps like Google Maps, Uber, etc.
              </Text>
            </View>
          </View>
        )}

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>ABOUT</Text>
          
          <View style={styles.row}>
            <View style={styles.rowIcon}>
              <Ionicons name="information-circle" size={20} color={colors.neutral.textSecondary} />
            </View>
            <View style={styles.rowContent}>
              <Text style={typography.body}>Version</Text>
            </View>
            <Text style={typography.bodySecondary}>1.0.0</Text>
          </View>

          <View style={styles.divider} />

          <View style={styles.row}>
            <View style={styles.rowIcon}>
              <Ionicons name="shield-checkmark" size={20} color={colors.neutral.textSecondary} />
            </View>
            <View style={styles.rowContent}>
              <Text style={typography.body}>About GeoShield</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={colors.neutral.border} />
          </View>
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
  section: {
    marginBottom: spacing.xl,
    backgroundColor: colors.neutral.surface,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: colors.neutral.border,
  },
  sectionTitle: {
    ...typography.caption,
    paddingHorizontal: spacing.l,
    paddingTop: spacing.l,
    paddingBottom: spacing.s,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    backgroundColor: colors.neutral.background,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.m,
    paddingHorizontal: spacing.l,
    backgroundColor: colors.neutral.surface,
  },
  rowIcon: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: colors.primary.background,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: spacing.m,
  },
  rowContent: {
    flex: 1,
  },
  rowRight: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  divider: {
    height: 1,
    backgroundColor: colors.neutral.border,
    marginLeft: 64, // Aligns with text content
  },
  readyBadge: {
    backgroundColor: colors.semantic.success + '20',
    paddingHorizontal: spacing.s,
    paddingVertical: 2,
    borderRadius: 4,
    marginRight: spacing.s,
  },
  readyBadgeText: {
    ...typography.caption,
    color: colors.semantic.success,
    fontWeight: '600',
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: spacing.l,
    paddingVertical: spacing.m,
    backgroundColor: colors.neutral.background,
  },
  infoText: {
    ...typography.caption,
    flex: 1,
    marginLeft: spacing.s,
    color: colors.neutral.textSecondary,
  },
});

import React from 'react';
import { View, Text, FlatList, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { typography } from '../theme/typography';
import { globalStyles } from '../theme/globalStyles';
import { spacing } from '../theme/spacing';
import { ActivityLogItem, ActivityLogItemProps } from '../components/ActivityLogItem';

const MOCK_DATA: ActivityLogItemProps[] = [
  { appName: 'Uber', iconName: 'car', timestamp: '10 mins ago', isProtected: true },
  { appName: 'Google Maps', iconName: 'map', timestamp: '1 hour ago', isProtected: false },
  { appName: 'Swiggy', iconName: 'fast-food', timestamp: '2 hours ago', isProtected: true },
  { appName: 'Weather', iconName: 'partly-sunny', timestamp: '5 hours ago', isProtected: true },
];

export default function ActivityScreen() {
  return (
    <SafeAreaView style={globalStyles.screenContainer}>
      <View style={styles.header}>
        <Text style={typography.h1}>Activity Log</Text>
        <Text style={[typography.bodySecondary, { marginTop: spacing.s }]}>
          Recent location requests by your apps
        </Text>
      </View>
      
      <FlatList
        data={MOCK_DATA}
        keyExtractor={(item, index) => `${item.appName}-${index}`}
        contentContainerStyle={styles.listContainer}
        renderItem={({ item }) => <ActivityLogItem {...item} />}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: spacing.l,
    paddingTop: spacing.xl,
    paddingBottom: spacing.m,
  },
  listContainer: {
    paddingBottom: spacing.xxl,
  },
});

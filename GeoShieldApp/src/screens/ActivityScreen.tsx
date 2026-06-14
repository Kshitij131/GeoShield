import React from 'react';
import { View, Text, FlatList, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { typography } from '../theme/typography';
import { globalStyles } from '../theme/globalStyles';
import { spacing } from '../theme/spacing';
import { ActivityLogItem, ActivityLogItemProps } from '../components/ActivityLogItem';
import { useLocationStore } from '../store/useLocationStore';
import { colors } from '../theme/colors';

const formatRelativeTime = (isoTimestamp: string) => {
  const time = new Date(isoTimestamp).getTime();
  if (Number.isNaN(time)) {
    return 'Just now';
  }

  const diffMs = Date.now() - time;
  const diffSec = Math.max(Math.floor(diffMs / 1000), 0);
  const diffMin = Math.floor(diffSec / 60);
  const diffHour = Math.floor(diffMin / 60);
  const diffDay = Math.floor(diffHour / 24);

  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin} min${diffMin === 1 ? '' : 's'} ago`;
  if (diffHour < 24) return `${diffHour} hour${diffHour === 1 ? '' : 's'} ago`;
  return `${diffDay} day${diffDay === 1 ? '' : 's'} ago`;
};

export default function ActivityScreen() {
  const { activityLog } = useLocationStore();
  const data: ActivityLogItemProps[] = activityLog.map((entry) => ({
    appName: entry.appName,
    iconName: entry.iconName,
    timestamp: formatRelativeTime(entry.timestamp),
    isProtected: entry.isProtected,
  }));

  return (
    <SafeAreaView style={globalStyles.screenContainer}>
      <View style={styles.header}>
        <Text style={typography.h1}>Activity Log</Text>
        <Text style={[typography.bodySecondary, { marginTop: spacing.s }]}>
          Recent location requests by your apps
        </Text>
      </View>
      
      <FlatList
        data={data}
        keyExtractor={(item, index) => `${item.appName}-${index}`}
        contentContainerStyle={styles.listContainer}
        renderItem={({ item }) => <ActivityLogItem {...item} />}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <Text style={typography.body}>No recent location requests</Text>
            <Text style={styles.emptySubtext}>New activity will appear here.</Text>
          </View>
        }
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
  emptyState: {
    alignItems: 'center',
    paddingVertical: spacing.xl,
    paddingHorizontal: spacing.l,
  },
  emptySubtext: {
    ...typography.caption,
    marginTop: spacing.s,
    color: colors.neutral.textSecondary,
  },
});

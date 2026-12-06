import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Screen, Text, useScreenPadding } from '@/components/ui';
import { GeofenceLogCard } from '@/features/geofence/GeofenceLogCard';
import { WidgetReliabilityCard } from '@/features/widgets/WidgetSettingsSection';
import { radius, spacing, useTheme } from '@/theme';

/** מסך אבחון: מה קורה ברקע בזיהוי "מי בבית" וברענון הווידג'טים. */
export default function DiagnosticsScreen() {
  const { colors } = useTheme();
  const pad = useScreenPadding();
  return (
    <Screen>
      <ScrollView contentContainerStyle={[pad, { paddingBottom: spacing.xxl * 2, gap: spacing.xl }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <Pressable onPress={() => router.back()} accessibilityLabel="חזרה" style={{ width: 40, height: 40, borderRadius: radius.pill, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="chevron-forward" size={22} color={colors.text} />
          </Pressable>
          <Text variant="title">{'אבחון'}</Text>
        </View>
        <View style={{ gap: spacing.sm }}>
          <Text variant="label" muted>{'מי בבית'}</Text>
          <GeofenceLogCard />
        </View>
        <View style={{ gap: spacing.sm }}>
          <Text variant="label" muted>{"ווידג'טים"}</Text>
          <WidgetReliabilityCard />
        </View>
      </ScrollView>
    </Screen>
  );
}

import React, { useEffect } from 'react';
import { Platform, View } from 'react-native';
import { Tabs } from 'expo-router';
import * as Haptics from '@/lib/haptics';
import { SwipeTabs } from '@/components/gestures';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { familyFor, useTheme } from '@/theme';

const tabs = [
  { name: 'index', title: 'בית', icon: 'home' },
  { name: 'shopping', title: 'קניות', icon: 'cart' },
  { name: 'car', title: 'רכב', icon: 'car' },
  { name: 'announcements', title: 'מודעות', icon: 'megaphone' },
  { name: 'issues', title: 'תקלות', icon: 'construct' },
] as const;

/** בדפדפן הטקסט גבוה יותר מבאפליקציה, וגובה ברירת המחדל (49) חותך את הכיתוב. */
const WEB_BAR_HEIGHT = 60;

/** אייקון הלשונית, עם פס כתום קטן מעליו שנמתח כשהלשונית נבחרת. */
function TabIcon({ name, color, size, focused }: { name: string; color: string; size: number; focused: boolean }) {
  const { colors } = useTheme();
  const w = useSharedValue(focused ? 18 : 0);
  useEffect(() => {
    w.value = focused ? withSpring(18, { duration: 260, dampingRatio: 0.7 }) : withTiming(0, { duration: 150 });
  }, [focused, w]);
  const bar = useAnimatedStyle(() => ({ width: w.value }));
  return (
    <View style={{ alignItems: 'center' }}>
      <Animated.View style={[{ position: 'absolute', top: -9, height: 3, borderRadius: 2, backgroundColor: colors.primary }, bar]} />
      <Ionicons name={(focused ? name : `${name}-outline`) as any} color={color} size={size} />
    </View>
  );
}

export default function TabsLayout() {
  const { colors } = useTheme();
  const { bottom } = useSafeAreaInsets();
  const webBar = Platform.OS === 'web' ? { height: WEB_BAR_HEIGHT + bottom } : null;
  return (
    <Tabs
      // החלקה ימינה/שמאלה בין הלשוניות
      screenLayout={({ children, route, navigation }) => {
        const index = tabs.findIndex((t) => t.name === route.name);
        if (index < 0) return children;
        return (
          <SwipeTabs index={index} count={tabs.length} onGo={(i) => navigation.navigate(tabs[i].name as never)}>
            {children}
          </SwipeTabs>
        );
      }}
      screenListeners={{ tabPress: () => { Haptics.selectionAsync().catch(() => {}); } }}
      screenOptions={{
      headerShown: false, tabBarAllowFontScaling: false,
      tabBarActiveTintColor: colors.ink, tabBarInactiveTintColor: colors.textMuted,
      tabBarLabelStyle: { fontFamily: familyFor(500), fontWeight: 'normal' },
      tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border, ...webBar },
      // רקע כהה/בהיר לפי הערכה גם בזמן המעבר, ומעבר עמעום קצר במקום הבזק
      sceneStyle: { backgroundColor: colors.bg },
      animation: 'fade',
    }}>
      {tabs.map((t) => (
        <Tabs.Screen key={t.name} name={t.name} options={{ title: t.title, tabBarIcon: ({ color, size, focused }) => <TabIcon name={t.icon} color={color as string} size={size} focused={focused} /> }} />
      ))}
    </Tabs>
  );
}

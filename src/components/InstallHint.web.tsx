import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Card, Text } from '@/components/ui';
import { spacing, useTheme } from '@/theme';

const KEY = 'install-hint-dismissed';

function shouldShow() {
  try {
    const nav = window.navigator as Navigator & { standalone?: boolean };
    // iPad מזדהה כ-Mac, ולכן בודקים גם מסך מגע
    const ios = /iPhone|iPad|iPod/.test(nav.userAgent) || (/Macintosh/.test(nav.userAgent) && nav.maxTouchPoints > 1);
    const installed = nav.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
    return ios && !installed && window.localStorage.getItem(KEY) !== '1';
  } catch {
    return false;
  }
}

/** באייפון, כשהאתר פתוח בדפדפן: הסבר איך להוסיף אותו למסך הבית. */
export function InstallHint() {
  const { colors } = useTheme();
  const [visible, setVisible] = useState(shouldShow);
  if (!visible) return null;
  const dismiss = () => {
    try { window.localStorage.setItem(KEY, '1'); } catch { /* לא קריטי */ }
    setVisible(false);
  };
  return (
    <Card style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, backgroundColor: colors.primarySoft }}>
      <Ionicons name="share-outline" size={24} color={colors.primary} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="label">כדאי להוסיף למסך הבית</Text>
        <Text variant="small" muted>{'לוחצים על כפתור השיתוף ובוחרים "הוספה למסך הבית". אחר כך פותחים מהאייקון ומתחברים שם.'}</Text>
      </View>
      <Pressable onPress={dismiss} accessibilityRole="button" accessibilityLabel="הסתרת ההסבר" hitSlop={10}>
        <Ionicons name="close" size={22} color={colors.textMuted} />
      </Pressable>
    </Card>
  );
}

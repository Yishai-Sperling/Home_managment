import React, { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, View, type LayoutChangeEvent } from 'react-native';
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { Alert } from '@/lib/alert';
import * as Haptics from 'expo-haptics';
import { Avatar } from '@/components/Avatar';
import { Card, Chip, Text } from '@/components/ui';
import { useSession } from '@/lib/session';
import { radius, spacing, useTheme } from '@/theme';
import type { PresenceStatus } from '@/types/database';
import { ETA_OPTIONS, effectivePresence, etaFromNow, presenceText } from './helpers';
import { useMembersPresence, useSetPresence } from './hooks';

const SEGMENTS: { key: 'home' | 'away' | 'soon'; label: string }[] = [
  { key: 'home', label: 'בבית' },
  { key: 'away', label: 'בחוץ' },
  { key: 'soon', label: 'חוזר עוד…' },
];

/** לוח המגנטים: שלושה טורים, בבית / בדרך / בחוץ. בכל טור הדיירים מסודרים זה מתחת לזה, ממורכזים. */
const COLUMNS: { key: 'home' | 'soon' | 'away'; label: string }[] = [
  { key: 'home', label: 'בבית' },
  { key: 'soon', label: 'בדרך' },
  { key: 'away', label: 'בחוץ' },
];
const HEADER_H = 34;
const SLOT_H = 72;
const colOf = (s: PresenceStatus | null) => (s === 'home' ? 0 : s === 'soon' ? 1 : 2);

/** מגנט אחד: מחליק אל המקום הפנוי בטור החדש בקפיץ, וקופץ קצת כשהוא "נצמד". */
function Magnet({ id, name, status, sub, slot, colWidth }: {
  id: string; name: string; status: PresenceStatus | null; sub: string | null; slot: number; colWidth: number;
}) {
  const { colors } = useTheme();
  const col = colOf(status);
  // בכיוון ימין-לשמאל הטור הראשון (בבית) מימין. תזוזה שלילית זזה שמאלה, אל הטורים הבאים.
  const x = useSharedValue(-col * colWidth);
  const y = useSharedValue(slot * SLOT_H);
  const scale = useSharedValue(1);
  const prevCol = useRef(col);
  const prevW = useRef(colWidth);
  useEffect(() => {
    const spring = { damping: 13, stiffness: 140, mass: 0.9 };
    if (prevW.current !== colWidth) {
      // הלוח שינה רוחב (סיבוב מסך, חלון דפדפן): קופצים למקום בלי אנימציה
      prevW.current = colWidth;
      x.value = -col * colWidth;
      y.value = slot * SLOT_H;
    } else {
      x.value = withSpring(-col * colWidth, spring);
      y.value = withSpring(slot * SLOT_H, spring);
      if (prevCol.current !== col) {
        scale.value = withSequence(withTiming(1, { duration: 380 }), withSpring(1.22, { damping: 6, stiffness: 400 }), withSpring(1, { damping: 8 }));
      }
    }
    prevCol.current = col;
  }, [col, slot, colWidth, x, y, scale]);
  const move = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { translateY: y.value }] }));
  const pop = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Animated.View
      accessible accessibilityLabel={`${name}: ${sub ?? COLUMNS[col].label}`}
      style={[{ position: 'absolute', top: HEADER_H + 8, start: 0, width: colWidth, height: SLOT_H - 4, alignItems: 'center', justifyContent: 'flex-start', paddingHorizontal: 4, opacity: status ? 1 : 0.55 }, move]}>
      <Animated.View style={pop}><Avatar name={name} id={id} size={36} magnet /></Animated.View>
      <Text variant="small" numberOfLines={1} style={{ marginTop: 3, fontWeight: '600', fontSize: 12, textAlign: 'center', color: col === 2 ? colors.textMuted : colors.text }}>{name.trim().split(/\s+/)[0]}</Text>
      {sub ? <Text numberOfLines={1} style={{ fontSize: 10, fontWeight: '600', textAlign: 'center', color: colors.primary }}>{sub}</Text> : null}
    </Animated.View>
  );
}

export function WhoIsHomeCard() {
  const { colors } = useTheme();
  const { session } = useSession();
  const uid = session?.user.id;
  const { data } = useMembersPresence();
  const set = useSetPresence();
  const [pickingEta, setPickingEta] = useState(false);
  const [boardW, setBoardW] = useState(0);

  const now = new Date();
  const members = data ?? [];
  const mine = members.find((m) => m.user_id === uid);
  const myStatus = mine ? effectivePresence(mine, now) : null;
  const homeCount = members.filter((m) => effectivePresence(m, now) === 'home').length;

  const apply = (status: PresenceStatus | null, eta?: string | null) => {
    set.mutate({ status, eta }, {
      onError: () => Alert.alert('שגיאה', 'לא הצלחנו לעדכן את הסטטוס. נסו שוב.'),
    });
  };

  const choose = (key: 'home' | 'away' | 'soon') => {
    Haptics.selectionAsync().catch(() => {});
    if (key === 'soon') {
      if (myStatus === 'soon' && !pickingEta) { apply(null); return; }
      setPickingEta((v) => !v);
      return;
    }
    setPickingEta(false);
    apply(myStatus === key ? null : key);
  };

  const pickEta = (minutes: number) => {
    Haptics.selectionAsync().catch(() => {});
    setPickingEta(false);
    apply('soon', etaFromNow(minutes));
  };

  if (members.length === 0) return null;
  const showSoonActive = pickingEta || myStatus === 'soon';
  const colWidth = boardW / 3;
  // כל דייר מקבל את המקום הפנוי הבא בטור שלו, לפי סדר הרשימה, כך שכל טור מסודר מלמעלה בלי חורים
  const filled = [0, 0, 0];
  const placed = members.map((m) => {
    const s = effectivePresence(m, now);
    const c = colOf(s);
    return { m, s, slot: filled[c]++ };
  });
  const maxSlots = Math.max(1, ...filled);

  return (
    <Card style={{ gap: spacing.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text variant="heading">מי בבית</Text>
        <View style={{ backgroundColor: colors.surfaceAlt, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3 }}>
          <Text variant="small" style={{ fontWeight: '600' }}>{homeCount} בבית</Text>
        </View>
      </View>

      <View
        onLayout={(e: LayoutChangeEvent) => setBoardW(e.nativeEvent.layout.width)}
        style={{ height: HEADER_H + 8 + maxSlots * SLOT_H + 4, backgroundColor: colors.surfaceAlt, borderRadius: radius.lg, overflow: 'hidden' }}>
        <View style={{ flexDirection: 'row', height: HEADER_H, borderBottomWidth: 1, borderColor: colors.border }}>
          {COLUMNS.map((c, i) => (
            <View key={c.key} style={{ flex: 1, alignItems: 'center', justifyContent: 'center', borderStartWidth: i ? 1 : 0, borderStyle: 'dashed', borderColor: colors.borderStrong }}>
              <Text variant="small" muted style={{ fontWeight: '600', fontSize: 12 }}>{c.label}</Text>
            </View>
          ))}
        </View>
        {boardW > 0 ? placed.map(({ m, s, slot }) => {
          return (
            <Magnet key={m.user_id} id={m.user_id} name={m.profile?.full_name ?? 'דייר'} status={s} slot={slot} colWidth={colWidth}
              sub={s === 'soon' || s === null ? presenceText(m, now) : null} />
          );
        }) : null}
      </View>

      {mine ? (
        <View style={{ gap: spacing.sm }}>
          <View accessibilityRole="radiogroup" accessibilityLabel="הסטטוס שלי" style={{ flexDirection: 'row', backgroundColor: colors.surfaceAlt, borderRadius: radius.md, padding: 3 }}>
            {SEGMENTS.map((seg) => {
              const selected = seg.key === 'soon' ? showSoonActive : myStatus === seg.key;
              return (
                <Pressable key={seg.key} onPress={() => choose(seg.key)} accessibilityRole="radio" accessibilityState={{ selected }}
                  style={{ flex: 1, paddingVertical: 10, borderRadius: radius.md - 3, alignItems: 'center', backgroundColor: selected ? colors.ink : 'transparent' }}>
                  <Text variant="label" style={{ color: selected ? colors.inkText : colors.text }}>{seg.label}</Text>
                </Pressable>
              );
            })}
          </View>
          {pickingEta ? (
            <Animated.View entering={Platform.OS === 'web' ? undefined : FadeIn.duration(180)} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
              {ETA_OPTIONS.map((o) => <Chip key={o.minutes} label={o.label} onPress={() => pickEta(o.minutes)} />)}
            </Animated.View>
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}

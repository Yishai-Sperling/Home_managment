import React, { useSyncExternalStore } from 'react';
import { Modal, Pressable, View, type AlertButton } from 'react-native';
import { Button, Text } from '@/components/ui';
import { radius, spacing, useTheme } from '@/theme';

interface Entry { id: number; title: string; message?: string; buttons: AlertButton[] }

let queue: Entry[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const current = () => queue[0] ?? null;

/** אותו ממשק כמו Alert של React Native; ההודעות מוצגות אחת אחרי השנייה ב-AlertHost. */
export const Alert = {
  alert(title: string, message?: string, buttons?: AlertButton[]) {
    queue = [...queue, { id: nextId++, title, message, buttons: buttons?.length ? buttons : [{ text: 'אישור' }] }];
    emit();
  },
};

function close(entry: Entry, button?: AlertButton) {
  if (current()?.id !== entry.id) return; // לחיצה כפולה
  queue = queue.slice(1);
  emit();
  button?.onPress?.();
}

const VARIANT = { cancel: 'secondary', destructive: 'danger', default: 'primary' } as const;

export function AlertHost() {
  const { colors } = useTheme();
  const entry = useSyncExternalStore(subscribe, current, () => null);
  if (!entry) return null;
  const cancel = entry.buttons.find((b) => b.style === 'cancel');
  const row = entry.buttons.length <= 2;
  return (
    <Modal key={entry.id} visible transparent animationType="fade" onRequestClose={() => close(entry, cancel)}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl }}>
        <Pressable accessibilityLabel="סגירה" onPress={() => close(entry, cancel)}
          style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: 'rgba(0,0,0,0.45)' }} />
        <View accessibilityRole="alert" style={{ width: '100%', maxWidth: 380, backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.xl, gap: spacing.md }}>
          <Text variant="heading">{entry.title}</Text>
          {entry.message ? <Text muted>{entry.message}</Text> : null}
          <View style={{ flexDirection: row ? 'row' : 'column', gap: spacing.sm, marginTop: spacing.sm }}>
            {entry.buttons.map((b, i) => (
              <Button key={i} title={b.text ?? 'אישור'} variant={VARIANT[b.style ?? 'default']}
                style={{ ...(row ? { flex: 1 } : null), paddingHorizontal: spacing.md }} onPress={() => close(entry, b)} />
            ))}
          </View>
        </View>
      </View>
    </Modal>
  );
}

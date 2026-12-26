import React, { useRef, useState } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { Button, Text } from '@/components/ui';
import { radius, spacing, useTheme } from '@/theme';
import { beforeMinimum, fromInputs, toDateInput, toTimeInput } from './dateInput';
import type { PromptKind } from './useDateTimePrompt';

interface Options { kind: PromptKind; minimum?: Date }
interface State { base: Date; date: string; time: string; opts: Options }

const TITLES: Record<PromptKind, string> = { date: 'בחירת תאריך', time: 'בחירת שעה', datetime: 'בחירת תאריך ושעה' };

/** גרסת הדפדפן של בורר התאריך והשעה: שדות date/time של הדפדפן (באייפון נפתח הבורר של המערכת). */
export function useDateTimePrompt() {
  const { colors, scheme } = useTheme();
  const [state, setState] = useState<State | null>(null);
  const resolver = useRef<((d: Date | null) => void) | null>(null);

  const close = (result: Date | null) => {
    resolver.current?.(result);
    resolver.current = null;
    setState(null);
  };
  const prompt = (value: Date, opts: Options): Promise<Date | null> => new Promise((resolve) => {
    resolver.current = resolve;
    setState({ base: value, date: toDateInput(value), time: toTimeInput(value), opts });
  });

  const picked = state ? fromInputs(state.base, state.date, state.time) : null;
  const tooEarly = !!state && state.opts.kind !== 'time' && beforeMinimum(state.date, state.opts.minimum);
  const inputStyle: React.CSSProperties = {
    fontFamily: 'system-ui, -apple-system, sans-serif', fontSize: 20, padding: 12, width: '100%', boxSizing: 'border-box', textAlign: 'center',
    color: colors.text, backgroundColor: colors.bg, border: `1px solid ${colors.border}`, borderRadius: radius.md, colorScheme: scheme,
  };

  const sheet = state ? (
    <Modal transparent animationType="slide" visible onRequestClose={() => close(null)}>
      <Pressable accessibilityLabel="סגירה" style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' }} onPress={() => close(null)} />
      <View style={{ backgroundColor: colors.surface, padding: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.md }}>
        <Text variant="heading">{TITLES[state.opts.kind]}</Text>
        {state.opts.kind !== 'time' ? (
          <input type="date" aria-label="תאריך" style={inputStyle} value={state.date}
            min={state.opts.minimum ? toDateInput(state.opts.minimum) : undefined}
            onChange={(e) => { const date = e.target.value; setState((s) => (s ? { ...s, date } : s)); }} />
        ) : null}
        {state.opts.kind !== 'date' ? (
          <input type="time" aria-label="שעה" style={inputStyle} value={state.time}
            onChange={(e) => { const time = e.target.value; setState((s) => (s ? { ...s, time } : s)); }} />
        ) : null}
        {tooEarly ? <Text variant="small" style={{ color: colors.danger }}>אי אפשר לבחור תאריך שעבר</Text> : null}
        <View style={{ flexDirection: 'row', gap: spacing.md }}>
          <Button title="ביטול" variant="secondary" style={{ flex: 1 }} onPress={() => close(null)} />
          <Button title="אישור" style={{ flex: 1 }} disabled={!picked || tooEarly} onPress={() => close(picked)} />
        </View>
      </View>
    </Modal>
  ) : null;

  return { prompt, sheet };
}

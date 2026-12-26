import { HouseHeader } from '@/features/house';
import React, { useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Modal, Pressable, ScrollView, View, useWindowDimensions, type HostInstance } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Alert } from '@/lib/alert';
import Animated, { Easing, interpolate, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useListMotion } from '@/theme/motion';
import { uuid } from '@/lib/uuid';
import * as Haptics from 'expo-haptics';
import { Avatar, avatarColor } from '@/components/Avatar';
import { Button, Chip, EmptyState, Input, Screen, Text, useScreenPadding } from '@/components/ui';
import { radius, spacing, useTheme } from '@/theme';
import { announcementTypeLabels, priorityLabels } from '@/lib/labels';
import { useSession } from '@/lib/session';
import type { Announcement, AnnouncementType, Priority } from '@/types/database';
import { useAddAnnouncement, useAnnouncements, useDeleteAnnouncement, useIsAdmin, useMemberNames, useUpdateAnnouncement } from './hooks';
import {
  announcementToForm, canDeleteAnnouncement, canEditAnnouncement, emptyAnnouncementForm, formatEventDate,
  formToAnnouncementFields, parseEventDate, shiftDate, todayISO, type AnnouncementForm as AnnouncementFormState,
} from './helpers';

const types = Object.keys(announcementTypeLabels) as AnnouncementType[];
const priorities: Priority[] = ['low', 'normal', 'high'];
const typeIcon: Record<AnnouncementType, string> = { general: '📢', event: '🎉', reminder: '⏰', visit: '🚪' };

type Rect = { x: number; y: number; w: number; h: number };

/** הטיה קבועה לכל פתק, נגזרת מה-id כדי שלא תקפוץ בכל רינדור */
const tiltOf = (id: string) => ((id.charCodeAt(0) + id.charCodeAt(id.length - 1)) % 3) - 1;

export default function AnnouncementsScreen() {
  const pad = useScreenPadding();
  const { width: winW } = useWindowDimensions();
  const { session } = useSession();
  const isAdmin = useIsAdmin();
  const { data, isLoading, refetch, isRefetching } = useAnnouncements();
  const motion = useListMotion(!isLoading);
  const del = useDeleteAnnouncement();
  const names = useMemberNames();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Announcement | null>(null);
  const [listW, setListW] = useState(0);
  const [opened, setOpened] = useState<{ a: Announcement; from: Rect } | null>(null);
  const noteRefs = useRef<Record<string, HostInstance | null>>({});

  // שני פתקים בשורה בטלפון, שלושה כשהמסך רחב (טאבלט או דפדפן במחשב)
  const cols = winW >= 700 ? 3 : 2;
  const gap = spacing.md;
  const noteW = listW > 0 ? (listW - gap * (cols - 1)) / cols : 0;

  const openNote = (a: Announcement) => {
    Haptics.selectionAsync().catch(() => {});
    const node = noteRefs.current[a.id];
    if (!node) { setOpened({ a, from: { x: 0, y: 0, w: 0, h: 0 } }); return; }
    node.measureInWindow((x, y, w, h) => setOpened({ a, from: { x, y, w, h } }));
  };

  const confirmDelete = (a: Announcement, after?: () => void) =>
    Alert.alert('מחיקת מודעה', `למחוק את "${a.title}"?`, [
      { text: 'ביטול', style: 'cancel' },
      { text: 'מחק', style: 'destructive', onPress: () => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {}); del.mutate(a.id); after?.(); } },
    ]);

  return (
    <Screen style={pad}>
      <HouseHeader />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.md }}>
        <Text variant="title">מודעות</Text>
        <Button title="+ מודעה חדשה" onPress={() => setOpen(true)} style={{ paddingVertical: 10 }} />
      </View>
      <FlatList
        key={`cols-${cols}`}
        data={data ?? []}
        keyExtractor={(a) => a.id}
        numColumns={cols}
        refreshing={isRefetching}
        onRefresh={refetch}
        onLayout={(e) => setListW(e.nativeEvent.layout.width)}
        columnWrapperStyle={{ gap }}
        contentContainerStyle={{ gap: gap + 4, paddingTop: 6, paddingBottom: 120 }}
        ListEmptyComponent={isLoading ? undefined : <EmptyState title="אין מודעות" hint="הוסיפו את המודעה הראשונה לבית" />}
        renderItem={({ item: a }) => (
          <Animated.View entering={motion.entering} exiting={motion.exiting} layout={motion.layout} style={{ width: noteW || undefined, flex: noteW ? undefined : 1 }}>
            <SmallNote
              a={a}
              author={names.get(a.created_by)}
              hidden={opened?.a.id === a.id}
              onPress={() => openNote(a)}
              setRef={(r) => { noteRefs.current[a.id] = r; }}
            />
          </Animated.View>
        )}
      />
      {opened ? (
        <OpenNote
          a={opened.a}
          from={opened.from}
          author={names.get(opened.a.created_by)}
          canEdit={canEditAnnouncement(opened.a, session?.user.id, isAdmin)}
          canDelete={canDeleteAnnouncement(opened.a, session?.user.id, isAdmin)}
          onEdit={() => { const a = opened.a; setOpened(null); setEditing(a); }}
          onDelete={(close) => confirmDelete(opened.a, close)}
          onClosed={() => setOpened(null)}
        />
      ) : null}
      <FormModal visible={open} onClose={() => setOpen(false)} />
      <FormModal visible={!!editing} editing={editing} onClose={() => setEditing(null)} />
    </Screen>
  );
}

/** המגנט שמחזיק את הפתק, בצבע של מי שכתב */
function Pin({ id }: { id: string }) {
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: -7, alignSelf: 'center', width: 16, height: 16, borderRadius: 8, backgroundColor: avatarColor(id),
      shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 3, shadowOffset: { width: 0, height: 2 }, elevation: 4 }} />
  );
}

const noteShadow = { shadowColor: '#000', shadowOpacity: 0.22, shadowRadius: 10, shadowOffset: { width: 0, height: 6 }, elevation: 3 } as const;

/** פתק קטן ברשת: סוג, כותרת, תאריך ומי כתב. לחיצה פותחת אותו בגדול. */
function SmallNote({ a, author, hidden, onPress, setRef }: {
  a: Announcement; author?: string; hidden: boolean; onPress: () => void; setRef: (r: HostInstance | null) => void;
}) {
  const { colors } = useTheme();
  const ink = colors.noteText;
  const high = a.priority === 'high';
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${a.title}, לחצו לפתיחה`}
      style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.97 : 1 }] })}>
      <View ref={setRef} collapsable={false} style={[
        { minHeight: 150, gap: 6, backgroundColor: colors.note, borderRadius: 3, padding: spacing.md, paddingTop: spacing.md + 4,
          transform: [{ rotate: `${tiltOf(a.id) * 1.4}deg` }], opacity: hidden ? 0 : a.priority === 'low' ? 0.85 : 1 },
        noteShadow,
      ]}>
        <Pin id={a.created_by} />
        {high ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, start: 0, width: 0, height: 0, borderTopWidth: 22, borderEndWidth: 22, borderTopColor: colors.primary, borderEndColor: 'transparent' }} /> : null}
        <Text variant="small" style={{ color: ink, fontWeight: '600' }}>{typeIcon[a.type]} {announcementTypeLabels[a.type]}</Text>
        <Text numberOfLines={3} style={{ color: ink, fontWeight: '700', fontSize: 16, lineHeight: 21 }}>{a.title}</Text>
        <View style={{ flex: 1 }} />
        {a.event_date ? <Text variant="small" style={{ color: ink, fontWeight: '600' }}>📅 {formatEventDate(a.event_date)}</Text> : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Avatar name={author} id={a.created_by} size={18} />
          <Text variant="small" numberOfLines={1} style={{ color: ink, flexShrink: 1 }}>{author ?? 'דייר'}</Text>
        </View>
      </View>
    </Pressable>
  );
}

/**
 * הפתק הפתוח: עף מהמקום שלו ברשת אל מרכז המסך, מתיישר וגדל, וכשסוגרים חוזר בדיוק למקום.
 * הפתק נבנה בגודל הסופי ומוזז בעזרת transform, כך שהאנימציה רצה על ה-UI thread.
 */
function OpenNote({ a, from, author, canEdit, canDelete, onEdit, onDelete, onClosed }: {
  a: Announcement; from: Rect; author?: string; canEdit: boolean; canDelete: boolean;
  onEdit: () => void; onDelete: (close: () => void) => void; onClosed: () => void;
}) {
  const { colors } = useTheme();
  const reduce = useReducedMotion();
  const { width: winW } = useWindowDimensions();
  const ink = colors.noteText;
  const high = a.priority === 'high';
  const t = useSharedValue(0);
  const dx = useSharedValue(0);
  const dy = useSharedValue(0);
  const s0 = useSharedValue(1);
  const tilt0 = tiltOf(a.id) * 1.4;
  const target = useRef<HostInstance | null>(null);
  const started = useRef(false);
  const closing = useRef(false);

  const start = () => {
    if (started.current) return;
    started.current = true;
    const go = () => { t.value = reduce ? 1 : withSpring(1, { damping: 16, stiffness: 170, mass: 0.9 }); };
    const node = target.current;
    if (!node || from.w === 0) { go(); return; }
    node.measureInWindow((x, y, w, h) => {
      dx.value = from.x + from.w / 2 - (x + w / 2);
      dy.value = from.y + from.h / 2 - (y + h / 2);
      s0.value = w > 0 ? from.w / w : 0.5;
      go();
    });
  };

  const close = () => {
    if (closing.current) return;
    closing.current = true;
    if (reduce) { onClosed(); return; }
    t.value = withTiming(0, { duration: 260, easing: Easing.out(Easing.cubic) }, (done) => { if (done) runOnJS(onClosed)(); });
  };

  const noteStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: interpolate(t.value, [0, 1], [dx.value, 0]) },
      { translateY: interpolate(t.value, [0, 1], [dy.value, 0]) },
      { scale: interpolate(t.value, [0, 1], [s0.value, 1]) },
      // באמצע הדרך הפתק מתנדנד קצת לצד השני, כמו נייר שמורידים מהמקרר
      { rotate: `${interpolate(t.value, [0, 0.5, 1], [tilt0, -tilt0 * 1.6, 0])}deg` },
    ],
  }));
  const backdrop = useAnimatedStyle(() => ({ opacity: interpolate(t.value, [0, 1], [0, 1]) }));
  const extras = useAnimatedStyle(() => ({ opacity: interpolate(t.value, [0.6, 1], [0, 1], 'clamp') }));

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={close}>
      <Animated.View style={[{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0, backgroundColor: 'rgba(0,0,0,0.45)' }, backdrop]}>
        <Pressable style={{ flex: 1 }} onPress={close} accessibilityLabel="סגירת המודעה" />
      </Animated.View>
      <View pointerEvents="box-none" style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg }}>
        <Animated.View ref={target} collapsable={false} onLayout={start} style={[
          { width: Math.min(winW - spacing.lg * 2, 440), maxHeight: '80%', backgroundColor: colors.note, borderRadius: 4, padding: spacing.lg, paddingTop: spacing.lg + 6 },
          noteShadow, noteStyle,
        ]}>
          <Pin id={a.created_by} />
          <ScrollView contentContainerStyle={{ gap: spacing.sm }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' }}>
              <View style={{ backgroundColor: 'rgba(0,0,0,0.08)', borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3 }}>
                <Text variant="small" style={{ color: ink, fontWeight: '600' }}>{typeIcon[a.type]} {announcementTypeLabels[a.type]}</Text>
              </View>
              {high ? (
                <View style={{ backgroundColor: colors.primary, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3 }}>
                  <Text variant="small" style={{ color: '#fff', fontWeight: '700' }}>עדיפות {priorityLabels.high}</Text>
                </View>
              ) : null}
              <View style={{ flex: 1 }} />
              <Pressable onPress={close} hitSlop={10} accessibilityLabel="סגירה"><Ionicons name="close" size={22} color={ink} /></Pressable>
            </View>
            <Text variant="heading" style={{ color: ink, fontWeight: '700', fontSize: 22, lineHeight: 28 }}>{a.title}</Text>
            {a.body ? <Text style={{ color: ink, fontSize: 16, lineHeight: 24 }}>{a.body}</Text> : null}
            {a.event_date ? <Text variant="label" style={{ color: ink }}>📅 {formatEventDate(a.event_date)}</Text> : null}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.xs }}>
              <Avatar name={author} id={a.created_by} size={24} />
              <Text variant="small" style={{ color: ink }}>{author ?? 'דייר'}</Text>
            </View>
            {canEdit || canDelete ? (
              <Animated.View style={[{ flexDirection: 'row', gap: spacing.lg, marginTop: spacing.md, paddingTop: spacing.md, borderTopWidth: 1, borderColor: 'rgba(0,0,0,0.12)' }, extras]}>
                {canEdit ? (
                  <Pressable hitSlop={10} accessibilityRole="button" accessibilityLabel="ערוך" onPress={onEdit}>
                    <Text style={{ color: ink, fontWeight: '700' }}>ערוך</Text>
                  </Pressable>
                ) : null}
                {canDelete ? (
                  <Pressable hitSlop={10} accessibilityRole="button" accessibilityLabel="מחק" onPress={() => onDelete(close)}>
                    <Text style={{ color: '#9A2A0C', fontWeight: '700' }}>מחק</Text>
                  </Pressable>
                ) : null}
              </Animated.View>
            ) : null}
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}

function FormModal({ visible, onClose, editing }: { visible: boolean; onClose: () => void; editing?: Announcement | null }) {
  const { colors } = useTheme();
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: colors.bg }}>
        {visible ? <AnnouncementForm key={editing?.id ?? 'new'} editing={editing} onClose={onClose} /> : null}
      </KeyboardAvoidingView>
    </Modal>
  );
}

function AnnouncementForm({ onClose, editing }: { onClose: () => void; editing?: Announcement | null }) {
  const { colors } = useTheme();
  const add = useAddAnnouncement();
  const update = useUpdateAnnouncement();
  const [form, setForm] = useState<AnnouncementFormState>(() => (editing ? announcementToForm(editing) : emptyAnnouncementForm));
  const { title, body, type, priority, dateText } = form;
  const setTitle = (v: string) => setForm((f) => ({ ...f, title: v }));
  const setBody = (v: string) => setForm((f) => ({ ...f, body: v }));
  const setType = (v: AnnouncementType) => setForm((f) => ({ ...f, type: v }));
  const setPriority = (v: Priority) => setForm((f) => ({ ...f, priority: v }));
  const setDateText = (v: string) => setForm((f) => ({ ...f, dateText: v }));

  const parsed = parseEventDate(dateText);
  const dateInvalid = dateText.trim() !== '' && !parsed;
  const canSave = title.trim().length > 0 && !dateInvalid;

  const save = () => {
    const fields = formToAnnouncementFields(form);
    if (!fields) return;
    if (editing) update.mutate({ id: editing.id, ...fields });
    else add.mutate({ id: uuid(), ...fields });
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    onClose();
  };
  const step = (days: number) => setDateText(shiftDate(parsed ?? todayISO(), days));

  return (
        <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg }} keyboardShouldPersistTaps="handled">
          <Text variant="title">{editing ? 'עריכת מודעה' : 'מודעה חדשה'}</Text>
          <Input label="כותרת" value={title} onChangeText={setTitle} placeholder="על מה המודעה?" />
          <Input label="תוכן" value={body} onChangeText={setBody} multiline style={{ minHeight: 90, textAlignVertical: 'top' }} />
          <View style={{ gap: spacing.sm }}>
            <Text variant="label" muted>סוג</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
              {types.map((t) => <Chip key={t} label={announcementTypeLabels[t]} selected={type === t} onPress={() => setType(t)} />)}
            </View>
          </View>
          <View style={{ gap: spacing.sm }}>
            <Text variant="label" muted>עדיפות</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
              {priorities.map((p) => <Chip key={p} label={priorityLabels[p]} selected={priority === p} onPress={() => setPriority(p)} />)}
            </View>
          </View>
          <View style={{ gap: spacing.sm }}>
            <Text variant="label" muted>תאריך אירוע (אופציונלי)</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, alignItems: 'center' }}>
              <Chip label="+" onPress={() => step(1)} />
              <Input value={dateText} onChangeText={setDateText} placeholder="YYYY-MM-DD" keyboardType="numbers-and-punctuation" style={{ minWidth: 150, textAlign: 'center' }} />
              <Chip label="−" onPress={() => step(-1)} />
              {dateText ? <Chip label="נקה" onPress={() => setDateText('')} /> : null}
            </View>
            {dateInvalid ? <Text variant="small" style={{ color: colors.danger }}>תאריך לא תקין, יש להזין בפורמט YYYY-MM-DD</Text> : null}
          </View>
          <View style={{ flexDirection: 'row', gap: spacing.md }}>
            <Button title={editing ? 'שמור' : 'פרסם'} onPress={save} disabled={!canSave} style={{ flex: 1 }} />
            <Button title="ביטול" variant="secondary" onPress={onClose} style={{ flex: 1 }} />
          </View>
        </ScrollView>
  );
}

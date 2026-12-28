import { HouseHeader } from '@/features/house';
import React, { useEffect, useRef, useState } from 'react';
import { FlatList, Modal, Pressable, ScrollView, View, useWindowDimensions, type HostInstance } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Alert } from '@/lib/alert';
import Animated, { Easing, interpolate, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useListMotion } from '@/theme/motion';
import { uuid } from '@/lib/uuid';
import * as Haptics from '@/lib/haptics';
import { Avatar, avatarColor } from '@/components/Avatar';
import { Button, Chip, EmptyState, Input, Screen, Text, useScreenPadding } from '@/components/ui';
import { SheetModal } from '@/components/sheet';
import { ActionSheet } from '@/features/car/ActionSheet';
import { useScrollToTop } from 'expo-router';
import { LongPressArea, useBlockTabSwipe, webLongPress } from '@/components/gestures';
import { radius, spacing, useTheme } from '@/theme';
import { announcementTypeLabels, priorityLabels } from '@/lib/labels';
import { useSession } from '@/lib/session';
import type { Announcement, AnnouncementType, Priority } from '@/types/database';
import { useAddAnnouncement, useAnnouncements, useDeleteAnnouncement, useIsAdmin, useMemberNames, useUpdateAnnouncement } from './hooks';
import {
  announcementToForm, canDeleteAnnouncement, canEditAnnouncement, emptyAnnouncementForm, formatEventDate,
  formToAnnouncementFields, parseEventDate, shiftDate, splitAnnouncements, todayISO, type AnnouncementForm as AnnouncementFormState,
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
  const [showOld, setShowOld] = useState(false);
  // מודעות שעבר זמנן (אירוע שעבר, או בלי תאריך ויותר מ-14 ימים) לא מוצגות בלוח, אבל לא נמחקות
  const { active, old } = splitAnnouncements(data ?? []);
  const oldIds = new Set(old.map((a) => a.id));
  const shown = showOld ? [...active, ...old] : active;
  const [editing, setEditing] = useState<Announcement | null>(null);
  const [listW, setListW] = useState(0);
  const [opened, setOpened] = useState<{ a: Announcement; from: Rect } | null>(null);
  // הפתק ברשת מוסתר רק אחרי שהעותק הפתוח כבר על המסך, כדי שלא יהיה רגע בלי אף אחד מהם
  const [hiddenId, setHiddenId] = useState<string | null>(null);
  const noteRefs = useRef<Record<string, HostInstance | null>>({});
  const [quick, setQuick] = useState<Announcement | null>(null);
  const listRef = useRef<FlatList<Announcement>>(null);
  useScrollToTop(listRef);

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
        ref={listRef}
        key={`cols-${cols}`}
        data={shown}
        keyExtractor={(a) => a.id}
        numColumns={cols}
        refreshing={isRefetching}
        onRefresh={refetch}
        onLayout={(e) => setListW(e.nativeEvent.layout.width)}
        columnWrapperStyle={{ gap }}
        contentContainerStyle={{ gap: gap - 2, paddingBottom: 120 }}
        ListEmptyComponent={isLoading ? undefined : old.length > 0
          ? <EmptyState title="אין מודעות עדכניות" hint="מודעות שעבר זמנן מוסתרות מהלוח" />
          : <EmptyState title="אין מודעות" hint="הוסיפו את המודעה הראשונה לבית" />}
        ListFooterComponent={old.length > 0 ? (
          <Button
            variant="ghost"
            title={showOld ? 'הסתרת מודעות ישנות' : `הצגת מודעות ישנות (${old.length})`}
            onPress={() => { Haptics.selectionAsync().catch(() => {}); setShowOld((v) => !v); }}
            style={{ alignSelf: 'center', marginTop: spacing.sm }}
          />
        ) : undefined}
        renderItem={({ item: a }) => (
          <Animated.View entering={motion.entering} exiting={motion.exiting} layout={motion.layout} style={{ width: noteW || undefined, flex: noteW ? undefined : 1 }}>
            <SmallNote
              a={a}
              author={names.get(a.created_by)}
              hidden={hiddenId === a.id}
              faded={oldIds.has(a.id)}
              onPress={() => openNote(a)}
              onLongPress={canEditAnnouncement(a, session?.user.id, isAdmin) || canDeleteAnnouncement(a, session?.user.id, isAdmin)
                ? () => setQuick(a)
                : undefined}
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
          onShown={() => setHiddenId(opened.a.id)}
          onEdit={() => { const a = opened.a; setOpened(null); setHiddenId(null); setEditing(a); }}
          onDelete={(close) => confirmDelete(opened.a, close)}
          onClosed={() => { setOpened(null); setHiddenId(null); }}
        />
      ) : null}
      {quick ? (
        <ActionSheet
          title={quick.title}
          lines={[]}
          actions={[
            { label: 'פתח את המודעה', icon: 'open-outline', onPress: () => { const a = quick; setQuick(null); openNote(a); } },
            ...(canEditAnnouncement(quick, session?.user.id, isAdmin) ? [{ label: 'ערוך', icon: 'create-outline' as const, onPress: () => { const a = quick; setQuick(null); setEditing(a); } }] : []),
            ...(canDeleteAnnouncement(quick, session?.user.id, isAdmin) ? [{ label: 'מחק', icon: 'trash-outline' as const, destructive: true, onPress: () => { const a = quick; setQuick(null); confirmDelete(a); } }] : []),
          ]}
          onClose={() => setQuick(null)}
        />
      ) : null}
      <FormModal visible={open} onClose={() => setOpen(false)} />
      <FormModal visible={!!editing} editing={editing} onClose={() => setEditing(null)} />
    </Screen>
  );
}

/** המגנט שמחזיק את הפתק, בצבע של מי שכתב. יושב על הקצה העליון של הפתק ולא נחתך. */
function Pin({ id, top = 2 }: { id: string; top?: number }) {
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top, alignSelf: 'center', zIndex: 2, width: 16, height: 16, borderRadius: 8, backgroundColor: avatarColor(id),
      shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 3, shadowOffset: { width: 0, height: 2 }, elevation: 4 }} />
  );
}

const PIN_ROOM = 9;
const noteShadow = { shadowColor: '#000', shadowOpacity: 0.22, shadowRadius: 10, shadowOffset: { width: 0, height: 6 }, elevation: 3 } as const;
const smallPad = { padding: spacing.md, paddingTop: spacing.md + 4 } as const;
const bigPad = { padding: spacing.lg, paddingTop: spacing.lg + 6 } as const;

/** מה שרואים על פתק קטן: סוג, כותרת, תאריך ומי כתב */
function SmallFace({ a, author }: { a: Announcement; author?: string }) {
  const { colors } = useTheme();
  const ink = colors.noteText;
  return (
    <>
      {a.priority === 'high' ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, start: 0, width: 0, height: 0, borderTopWidth: 22, borderEndWidth: 22, borderTopColor: colors.primary, borderEndColor: 'transparent' }} /> : null}
      <Text variant="small" style={{ color: ink, fontWeight: '600' }}>{typeIcon[a.type]} {announcementTypeLabels[a.type]}</Text>
      <Text numberOfLines={3} style={{ color: ink, fontWeight: '700', fontSize: 16, lineHeight: 21 }}>{a.title}</Text>
      <View style={{ flex: 1 }} />
      {a.event_date ? <Text variant="small" style={{ color: ink, fontWeight: '600' }}>📅 {formatEventDate(a.event_date)}</Text> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Avatar name={author} id={a.created_by} size={18} />
        <Text variant="small" numberOfLines={1} style={{ color: ink, flexShrink: 1 }}>{author ?? 'דייר'}</Text>
      </View>
    </>
  );
}

/** פתק קטן ברשת. לחיצה פותחת אותו בגדול. */
function SmallNote({ a, author, hidden, faded = false, onPress, onLongPress, setRef }: {
  a: Announcement; author?: string; hidden: boolean; faded?: boolean; onPress: () => void; onLongPress?: () => void; setRef: (r: HostInstance | null) => void;
}) {
  const { colors } = useTheme();
  return (
    <LongPressArea onLongPress={onLongPress}>
    <Pressable onPress={onPress} onLongPress={webLongPress(onLongPress)} delayLongPress={400} accessibilityRole="button" accessibilityLabel={`${a.title}, לחצו לפתיחה`}
      style={({ pressed }) => ({ paddingTop: PIN_ROOM, opacity: hidden ? 0 : (faded ? 0.5 : 1) * (pressed ? 0.85 : 1) })}>
      <Pin id={a.created_by} />
      {/* העטיפה לא מוטה, כך שהמדידה שלה היא בדיוק הגודל של הפתק, בלי התוספת של ההטיה */}
      <View ref={setRef} collapsable={false}>
        <View style={[
          { minHeight: 150, gap: 6, backgroundColor: colors.note, borderRadius: 3, ...smallPad,
            transform: [{ rotate: `${tiltOf(a.id) * 1.4}deg` }], opacity: a.priority === 'low' ? 0.85 : 1 },
          noteShadow,
        ]}>
          <SmallFace a={a} author={author} />
        </View>
      </View>
    </Pressable>
    </LongPressArea>
  );
}

/** התוכן המלא של פתק פתוח */
function BigFace({ a, author, canEdit, canDelete, onClose, onEdit, onDelete }: {
  a: Announcement; author?: string; canEdit: boolean; canDelete: boolean;
  onClose?: () => void; onEdit?: () => void; onDelete?: () => void;
}) {
  const { colors } = useTheme();
  const ink = colors.noteText;
  return (
    <View style={{ gap: spacing.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' }}>
        <View style={{ backgroundColor: 'rgba(0,0,0,0.08)', borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3 }}>
          <Text variant="small" style={{ color: ink, fontWeight: '600' }}>{typeIcon[a.type]} {announcementTypeLabels[a.type]}</Text>
        </View>
        {a.priority === 'high' ? (
          <View style={{ backgroundColor: colors.primary, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3 }}>
            <Text variant="small" style={{ color: '#fff', fontWeight: '700' }}>עדיפות {priorityLabels.high}</Text>
          </View>
        ) : null}
        <View style={{ flex: 1 }} />
        <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="סגירה"><Ionicons name="close" size={22} color={ink} /></Pressable>
      </View>
      <Text variant="heading" style={{ color: ink, fontWeight: '700', fontSize: 22, lineHeight: 28 }}>{a.title}</Text>
      {a.body ? <Text style={{ color: ink, fontSize: 16, lineHeight: 24 }}>{a.body}</Text> : null}
      {a.event_date ? <Text variant="label" style={{ color: ink }}>📅 {formatEventDate(a.event_date)}</Text> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.xs }}>
        <Avatar name={author} id={a.created_by} size={24} />
        <Text variant="small" style={{ color: ink }}>{author ?? 'דייר'}</Text>
      </View>
      {canEdit || canDelete ? (
        <View style={{ flexDirection: 'row', gap: spacing.lg, marginTop: spacing.md, paddingTop: spacing.md, borderTopWidth: 1, borderColor: 'rgba(0,0,0,0.12)' }}>
          {canEdit ? (
            <Pressable hitSlop={10} accessibilityRole="button" accessibilityLabel="ערוך" onPress={onEdit}>
              <Text style={{ color: ink, fontWeight: '700' }}>ערוך</Text>
            </Pressable>
          ) : null}
          {canDelete ? (
            <Pressable hitSlop={10} accessibilityRole="button" accessibilityLabel="מחק" onPress={onDelete}>
              <Text style={{ color: '#9A2A0C', fontWeight: '700' }}>מחק</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const OPEN_EASE = Easing.bezier(0.2, 0.9, 0.1, 1);
const CLOSE_EASE = Easing.bezier(0.4, 0, 0.2, 1);

/**
 * הפתק הפתוח. הנייר עצמו גדל ממידות הפתק הקטן אל המרכז (מיקום, רוחב וגובה), כך שבתחילת הפתיחה
 * ובסוף הסגירה הוא בדיוק במקום ובגודל של הפתק ברשת, בלי קפיצה. התוכן הקטן דוהה החוצה והמלא דוהה פנימה.
 */
function OpenNote({ a, from, author, canEdit, canDelete, onShown, onEdit, onDelete, onClosed }: {
  a: Announcement; from: Rect; author?: string; canEdit: boolean; canDelete: boolean;
  onShown: () => void; onEdit: () => void; onDelete: (close: () => void) => void; onClosed: () => void;
}) {
  const { colors } = useTheme();
  useBlockTabSwipe();
  const reduce = useReducedMotion();
  const { width: winW, height: winH } = useWindowDimensions();
  const [contentH, setContentH] = useState<number | null>(null);
  const t = useSharedValue(0);
  const closing = useRef(false);
  const shown = useRef(false);
  const tilt0 = tiltOf(a.id) * 1.4;

  // אם לא הצלחנו למדוד את הפתק ברשת, הוא צומח מריבוע קטן במרכז
  const src = from.w > 0 ? from : { x: winW / 2 - 60, y: winH / 2 - 60, w: 120, h: 120 };
  const w1 = Math.min(winW - spacing.lg * 2, 440);
  const h1 = contentH == null ? src.h : Math.min(contentH, winH * 0.8);
  const x1 = (winW - w1) / 2;
  const y1 = (winH - h1) / 2;

  useEffect(() => {
    if (contentH == null) return;
    t.set(reduce ? 1 : withTiming(1, { duration: 420, easing: OPEN_EASE }));
  }, [contentH, reduce, t]);

  const close = () => {
    if (closing.current) return;
    closing.current = true;
    if (reduce) { onClosed(); return; }
    t.set(withTiming(0, { duration: 340, easing: CLOSE_EASE }, (done) => { if (done) runOnJS(onClosed)(); }));
  };

  const paper = useAnimatedStyle(() => ({
    left: interpolate(t.value, [0, 1], [src.x, x1]),
    top: interpolate(t.value, [0, 1], [src.y, y1]),
    width: interpolate(t.value, [0, 1], [src.w, w1]),
    height: interpolate(t.value, [0, 1], [src.h, h1]),
    transform: [{ rotate: `${interpolate(t.value, [0, 1], [tilt0, 0])}deg` }],
    shadowOpacity: interpolate(t.value, [0, 1], [0.22, 0.4]),
  }));
  const smallLayer = useAnimatedStyle(() => ({ opacity: interpolate(t.value, [0, 0.35], [1, 0], 'clamp') }));
  const bigLayer = useAnimatedStyle(() => ({ opacity: interpolate(t.value, [0.4, 0.9], [0, 1], 'clamp') }));
  const backdrop = useAnimatedStyle(() => ({ opacity: t.value }));

  const face = { a, author, canEdit, canDelete };
  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={close}>
      {/* בתוך החלון משתמשים בקואורדינטות פיזיות (משמאל), כמו המדידה, ומחזירים ימין-לשמאל בתוך הנייר */}
      <View style={{ flex: 1, direction: 'ltr' }}>
        <Animated.View style={[{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: 'rgba(0,0,0,0.45)' }, backdrop]}>
          <Pressable style={{ flex: 1 }} onPress={close} accessibilityLabel="סגירת המודעה" />
        </Animated.View>

        {/* מדידה שקופה של הגובה של התוכן המלא, ברוחב הסופי */}
        <View pointerEvents="none" style={{ position: 'absolute', top: -10000, left: 0, width: w1, opacity: 0, direction: 'rtl', ...bigPad }}
          onLayout={(e) => setContentH(e.nativeEvent.layout.height)}>
          <BigFace {...face} />
        </View>

        <Animated.View
          onLayout={() => { if (!shown.current) { shown.current = true; onShown(); } }}
          style={[{ position: 'absolute', shadowColor: '#000', shadowRadius: 18, shadowOffset: { width: 0, height: 10 }, elevation: 12 }, paper]}>
          <View style={{ flex: 1, backgroundColor: colors.note, borderRadius: 4, overflow: 'hidden', direction: 'rtl' }}>
            <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, start: 0, width: src.w, height: src.h, gap: 6, ...smallPad }, smallLayer]}>
              <SmallFace a={a} author={author} />
            </Animated.View>
            <Animated.View style={[{ position: 'absolute', top: 0, start: 0, width: w1, height: h1 }, bigLayer]}>
              <ScrollView contentContainerStyle={bigPad}>
                <BigFace {...face} onClose={close} onEdit={onEdit} onDelete={() => onDelete(close)} />
              </ScrollView>
            </Animated.View>
          </View>
          <Pin id={a.created_by} top={-7} />
        </Animated.View>
      </View>
    </Modal>
  );
}

function FormModal({ visible, onClose, editing }: { visible: boolean; onClose: () => void; editing?: Announcement | null }) {
  return (
    <SheetModal visible={visible} onClose={onClose} title={editing ? 'עריכת מודעה' : 'מודעה חדשה'}>
        {visible ? <AnnouncementForm key={editing?.id ?? 'new'} editing={editing} onClose={onClose} /> : null}
      </SheetModal>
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

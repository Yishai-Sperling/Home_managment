import { HouseHeader } from '@/features/house';
import React, { useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Pressable, ScrollView, View } from 'react-native';
import { ScrollView as GHScrollView } from 'react-native-gesture-handler';
import { useScrollToTop } from 'expo-router';
import { Alert } from '@/lib/alert';
import Animated from 'react-native-reanimated';
import { useListMotion } from '@/theme/motion';
import { uuid } from '@/lib/uuid';
import * as Haptics from '@/lib/haptics';
import * as ImagePicker from 'expo-image-picker';
import { Avatar } from '@/components/Avatar';
import { useSession } from '@/lib/session';
import { useIsAdmin } from '@/features/announcements/hooks';
import { Button, Card, Chip, EmptyState, Input, Screen, Text, useScreenPadding } from '@/components/ui';
import { SheetModal } from '@/components/sheet';
import { ActionSheet } from '@/features/car/ActionSheet';
import { LongPressArea, webLongPress } from '@/components/gestures';
import { radius, spacing, useTheme, type Colors } from '@/theme';
import { issueCategoryLabels, issueStatusLabels, issueUrgencyLabels } from '@/lib/labels';
import type { Issue, IssueCategory, IssueStatus, IssueUrgency } from '@/types/database';
import {
  memberName, newCommentId, useAddIssueComment, useArchiveIssue, useAssignIssue, useDeleteIssue, useDeleteIssueComment,
  useIssueCommentCounts, useIssueComments, useIssueHouseMembers, useIssueImageUrl, useIssues, useReportIssue, useUpdateIssue, useUpdateIssueStatus,
} from './hooks';
import { relativeTime } from '@/features/dashboard/summary';
import { canDeleteIssue, canEditIssue, formToIssueFields, issueToForm, memberNameMap, type IssueFilter, type IssueForm } from './helpers';

const categories = Object.keys(issueCategoryLabels) as IssueCategory[];
const urgencies: IssueUrgency[] = ['low', 'normal', 'urgent'];
const statuses: IssueStatus[] = ['open', 'in_progress', 'closed'];
const filters: IssueFilter[] = ['all', ...statuses, 'archived'];
const filterLabel = (f: IssueFilter) => (f === 'all' ? 'הכל' : f === 'archived' ? 'ארכיון' : issueStatusLabels[f]);

function urgencyColors(u: IssueUrgency, c: Colors) {
  return { urgent: [c.danger, '#fff'], normal: [c.warningSoft, c.warning], low: [c.surfaceAlt, c.textMuted] }[u];
}
function statusColors(s: IssueStatus, c: Colors) {
  return { open: [c.dangerSoft, c.danger], in_progress: [c.warningSoft, c.warning], closed: [c.successSoft, c.success] }[s];
}

function Badge({ label, colors }: { label: string; colors: string[] }) {
  return (
    <View style={{ backgroundColor: colors[0], borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3 }}>
      <Text variant="small" style={{ color: colors[1], fontWeight: '700' }}>{label}</Text>
    </View>
  );
}

export default function IssuesScreen() {
  const pad = useScreenPadding();
  const { colors } = useTheme();
  const [filter, setFilter] = useState<IssueFilter>('all');
  const { data, isLoading, refetch, isRefetching } = useIssues(filter);
  const motion = useListMotion(!isLoading);
  const members = useIssueHouseMembers().data ?? [];
  const commentCounts = useIssueCommentCounts().data;
  const [reporting, setReporting] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const names = memberNameMap(members);
  const selected = data?.find((i) => i.id === selectedId) ?? null;
  const editing = data?.find((i) => i.id === editingId) ?? null;
  const [quickId, setQuickId] = useState<string | null>(null);
  const quick = data?.find((i) => i.id === quickId) ?? null;
  const setStatus = useUpdateIssueStatus();
  const listRef = useRef<FlatList<Issue>>(null);
  useScrollToTop(listRef);

  return (
    <Screen style={pad}>
      <HouseHeader />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.md }}>
        <Text variant="title">תקלות</Text>
        <Button title="+ דיווח" onPress={() => setReporting(true)} style={{ paddingVertical: 10 }} />
      </View>
      <GHScrollView horizontal showsHorizontalScrollIndicator={false}
        style={{ flexGrow: 0, flexShrink: 0, marginHorizontal: -spacing.lg, marginBottom: spacing.md }}
        contentContainerStyle={{ gap: spacing.sm, paddingHorizontal: spacing.lg }}>
        {filters.map((f) => (
          <Chip key={f} label={filterLabel(f)} selected={filter === f} onPress={() => setFilter(f)} />
        ))}
      </GHScrollView>
      <FlatList
        ref={listRef}
        data={data ?? []}
        keyExtractor={(i) => i.id}
        refreshing={isRefetching}
        onRefresh={refetch}
        contentContainerStyle={{ gap: spacing.md, paddingBottom: 120 }}
        ListEmptyComponent={isLoading ? undefined : <EmptyState title={filter === 'archived' ? 'הארכיון ריק' : 'אין תקלות'} hint={filter === 'archived' ? 'תקלות שהועברו לארכיון יופיעו כאן' : 'הכל תקין בבית'} />}
        renderItem={({ item: i }) => {
          const assignee = members.find((m) => m.user_id === i.assignee_id);
          return (
            <Animated.View entering={motion.entering} exiting={motion.exiting} layout={motion.layout}>
              <LongPressArea onLongPress={() => setQuickId(i.id)}>
              <Pressable
                onPress={() => setSelectedId(i.id)}
                onLongPress={webLongPress(() => setQuickId(i.id))}
                delayLongPress={400}
                accessibilityHint="לחיצה ארוכה לשינוי סטטוס מהיר">
                <Card style={[{ gap: spacing.sm }, i.urgency === 'urgent' && i.status !== 'closed' && { borderColor: colors.danger, borderWidth: 2 }, i.status === 'closed' && { opacity: 0.65 }]}>
                  <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'center' }}>
                    <Badge label={issueStatusLabels[i.status]} colors={statusColors(i.status, colors)} />
                    <Badge label={issueUrgencyLabels[i.urgency]} colors={urgencyColors(i.urgency, colors)} />
                    <Badge label={issueCategoryLabels[i.category]} colors={[colors.primarySoft, colors.primary]} />
                  </View>
                  <Text variant="heading">{i.title}</Text>
                  {i.description ? <Text muted numberOfLines={2}>{i.description}</Text> : null}
                  <View style={{ flexDirection: 'row', gap: spacing.md, alignItems: 'center' }}>
                    <Avatar name={names.get(i.created_by)} id={i.created_by} size={22} />
                    {assignee ? <Avatar name={memberName(assignee)} id={assignee.user_id} size={22} /> : null}
                    {assignee ? <Text variant="small" muted>👤 {memberName(assignee)}</Text> : null}
                    {i.image_path ? <Text variant="small" muted>📷 תמונה</Text> : null}
                    {commentCounts?.get(i.id) ? <Text variant="small" muted>💬 {commentCounts.get(i.id)}</Text> : null}
                  </View>
                </Card>
              </Pressable>
              </LongPressArea>
            </Animated.View>
          );
        }}
      />
      {quick ? (
        <ActionSheet
          title={quick.title}
          lines={[`סטטוס: ${issueStatusLabels[quick.status]}`]}
          actions={[
            ...statuses.filter((st) => st !== quick.status).map((st) => ({
              label: `סמן כ"${issueStatusLabels[st]}"`,
              icon: (st === 'closed' ? 'checkmark-circle-outline' : st === 'in_progress' ? 'build-outline' : 'alert-circle-outline') as 'build-outline',
              onPress: () => { setStatus.mutate({ id: quick.id, status: st }); setQuickId(null); },
            })),
            { label: 'פתח פרטים', icon: 'open-outline', onPress: () => { setQuickId(null); setSelectedId(quick.id); } },
          ]}
          onClose={() => setQuickId(null)}
        />
      ) : null}
      <ReportModal visible={reporting} onClose={() => setReporting(false)} />
      <DetailModal issue={selected} onClose={() => setSelectedId(null)} onEdit={() => { setEditingId(selectedId); setSelectedId(null); }} />
      <EditModal issue={editing} onClose={() => setEditingId(null)} />
    </Screen>
  );
}

function ReportModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const report = useReportIssue();
  const members = useIssueHouseMembers().data ?? [];
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<IssueCategory>('general');
  const [urgency, setUrgency] = useState<IssueUrgency>('normal');
  const [assignee, setAssignee] = useState<string | null>(null);
  const [imageUri, setImageUri] = useState<string | null>(null);

  const pick = async (camera: boolean) => {
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: 'images', quality: 0.5, allowsEditing: false, exif: false };
    try {
      if (camera) {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) return Alert.alert('אין הרשאת מצלמה');
      }
      const res = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
      if (!res.canceled) setImageUri(res.assets[0].uri);
    } catch {
      Alert.alert('לא ניתן לבחור תמונה');
    }
  };

  const reset = () => { setTitle(''); setDescription(''); setCategory('general'); setUrgency('normal'); setAssignee(null); setImageUri(null); };
  const save = () => {
    report.mutate(
      { id: uuid(), title: title.trim(), description: description.trim() || null, category, urgency, assignee_id: assignee, imageUri },
      { onError: () => Alert.alert('שליחת הדיווח נכשלה') },
    );
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    reset();
    onClose();
  };

  return (
    <SheetModal visible={visible} onClose={onClose} title="דיווח על תקלה">
        <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg }} keyboardShouldPersistTaps="handled">
          <Input label="כותרת" value={title} onChangeText={setTitle} placeholder="מה התקלה?" />
          <Input label="תיאור" value={description} onChangeText={setDescription} multiline style={{ minHeight: 90, textAlignVertical: 'top' }} />
          <ChipRow label="קטגוריה" items={categories} labels={issueCategoryLabels} value={category} onChange={setCategory} />
          <ChipRow label="דחיפות" items={urgencies} labels={issueUrgencyLabels} value={urgency} onChange={setUrgency} />
          <View style={{ gap: spacing.sm }}>
            <Text variant="label" muted>אחראי לטיפול (אופציונלי)</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
              <Chip label="ללא" selected={assignee === null} onPress={() => setAssignee(null)} />
              {members.map((m) => <Chip key={m.user_id} label={memberName(m)} selected={assignee === m.user_id} onPress={() => setAssignee(m.user_id)} />)}
            </View>
          </View>
          <View style={{ gap: spacing.sm }}>
            <Text variant="label" muted>תמונה</Text>
            {imageUri ? <Image source={{ uri: imageUri }} style={{ width: '100%', height: 200, borderRadius: radius.md }} resizeMode="cover" /> : null}
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <Chip label="📷 צלם" onPress={() => pick(true)} />
              <Chip label="🖼 גלריה" onPress={() => pick(false)} />
              {imageUri ? <Chip label="הסר" onPress={() => setImageUri(null)} /> : null}
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: spacing.md }}>
            <Button title="שלח דיווח" onPress={save} disabled={!title.trim()} style={{ flex: 1 }} />
            <Button title="ביטול" variant="secondary" onPress={onClose} style={{ flex: 1 }} />
          </View>
        </ScrollView>
      </SheetModal>
  );
}

function ChipRow<T extends string>({ label, items, labels, value, onChange }:
  { label: string; items: T[]; labels: Record<T, string>; value: T; onChange: (v: T) => void }) {
  return (
    <View style={{ gap: spacing.sm }}>
      <Text variant="label" muted>{label}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        {items.map((it) => <Chip key={it} label={labels[it]} selected={value === it} onPress={() => onChange(it)} />)}
      </View>
    </View>
  );
}

function EditModal({ issue, onClose }: { issue: Issue | null; onClose: () => void }) {
  return (
    <SheetModal visible={!!issue} onClose={onClose} title="עריכת תקלה">
        {issue ? <EditForm key={issue.id} issue={issue} onClose={onClose} /> : null}
      </SheetModal>
  );
}

function EditForm({ issue, onClose }: { issue: Issue; onClose: () => void }) {
  const update = useUpdateIssue();
  const [form, setForm] = useState<IssueForm>(() => issueToForm(issue));
  const fields = formToIssueFields(form);
  const save = () => {
    if (!fields) return;
    update.mutate({ id: issue.id, ...fields }, { onError: () => Alert.alert('שמירת השינויים נכשלה') });
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    onClose();
  };
  return (
    <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg }} keyboardShouldPersistTaps="handled">
      <Input label="כותרת" value={form.title} onChangeText={(v) => setForm({ ...form, title: v })} />
      <Input label="תיאור" value={form.description} onChangeText={(v) => setForm({ ...form, description: v })} multiline style={{ minHeight: 90, textAlignVertical: 'top' }} />
      <ChipRow label="קטגוריה" items={categories} labels={issueCategoryLabels} value={form.category} onChange={(v) => setForm({ ...form, category: v })} />
      <ChipRow label="דחיפות" items={urgencies} labels={issueUrgencyLabels} value={form.urgency} onChange={(v) => setForm({ ...form, urgency: v })} />
      <View style={{ flexDirection: 'row', gap: spacing.md }}>
        <Button title="שמור" onPress={save} disabled={!fields} style={{ flex: 1 }} />
        <Button title="ביטול" variant="secondary" onPress={onClose} style={{ flex: 1 }} />
      </View>
    </ScrollView>
  );
}

function DetailModal({ issue, onClose, onEdit }: { issue: Issue | null; onClose: () => void; onEdit: () => void }) {
  const { session } = useSession();
  const isAdmin = useIsAdmin();
  const { colors } = useTheme();
  const members = useIssueHouseMembers().data ?? [];
  const names = memberNameMap(members);
  const setStatus = useUpdateIssueStatus();
  const assign = useAssignIssue();
  const del = useDeleteIssue();
  const archive = useArchiveIssue();
  const img = useIssueImageUrl(issue?.image_path ?? null);
  const [imgFailed, setImgFailed] = useState(false);

  const confirmArchive = () => {
    if (!issue) return;
    Alert.alert('העברה לארכיון', `להעביר את "${issue.title}" לארכיון? אפשר לשחזר אותה משם.`, [
      { text: 'ביטול', style: 'cancel' },
      { text: 'העבר לארכיון', onPress: () => { archive.mutate({ id: issue.id, archived: true }); onClose(); } },
    ]);
  };
  const confirmDelete = () => {
    if (!issue) return;
    Alert.alert('מחיקה לצמיתות', `למחוק את "${issue.title}" לצמיתות? אי אפשר לשחזר.`, [
      { text: 'ביטול', style: 'cancel' },
      { text: 'מחק', style: 'destructive', onPress: () => { del.mutate(issue); onClose(); } },
    ]);
  };

  return (
    <SheetModal visible={!!issue} onClose={onClose} title="פרטי תקלה">
        {issue ? (
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg }}>
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <Badge label={issueUrgencyLabels[issue.urgency]} colors={urgencyColors(issue.urgency, colors)} />
              <Badge label={issueCategoryLabels[issue.category]} colors={[colors.primarySoft, colors.primary]} />
            </View>
            <Text variant="title">{issue.title}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <Avatar name={names.get(issue.created_by)} id={issue.created_by} size={24} />
              <Text variant="small" muted>דווח על ידי {names.get(issue.created_by) ?? 'דייר'}</Text>
            </View>
            {issue.assignee_id ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                <Avatar name={names.get(issue.assignee_id)} id={issue.assignee_id} size={24} />
                <Text variant="small" muted>באחריות {names.get(issue.assignee_id) ?? 'דייר'}</Text>
              </View>
            ) : null}
            {issue.description ? <Text>{issue.description}</Text> : null}
            {issue.image_path ? (
              img.data ? <Image source={{ uri: img.data }} onError={() => setImgFailed(true)} style={{ width: '100%', height: 240, borderRadius: radius.md }} resizeMode="cover" />
              : img.isError || imgFailed ? <Text muted>לא ניתן לטעון את התמונה{img.error ? `: ${(img.error as Error).message}` : ''}</Text>
              : <ActivityIndicator color={colors.primary} />
            ) : null}
            <View style={{ gap: spacing.sm }}>
              <Text variant="label" muted>סטטוס</Text>
              <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                {statuses.map((s) => (
                  <Chip key={s} label={issueStatusLabels[s]} selected={issue.status === s}
                    onPress={() => setStatus.mutate({ id: issue.id, status: s })} />
                ))}
              </View>
            </View>
            <View style={{ gap: spacing.sm }}>
              <Text variant="label" muted>אחראי לטיפול</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
                <Chip label="ללא" selected={issue.assignee_id === null} onPress={() => assign.mutate({ id: issue.id, assignee_id: null })} />
                {members.map((m) => (
                  <Chip key={m.user_id} label={memberName(m)} selected={issue.assignee_id === m.user_id}
                    onPress={() => assign.mutate({ id: issue.id, assignee_id: m.user_id })} />
                ))}
              </View>
            </View>
            {canEditIssue(issue, session?.user.id, isAdmin) ? <Button title="ערוך" variant="secondary" onPress={onEdit} /> : null}
            <Comments issueId={issue.id} />
            {canDeleteIssue(issue, session?.user.id, isAdmin) ? (
              issue.archived_at ? (
                <>
                  <Button title="שחזר מהארכיון" variant="secondary" onPress={() => { archive.mutate({ id: issue.id, archived: false }); onClose(); }} />
                  <Button title="מחק לצמיתות" variant="danger" onPress={confirmDelete} />
                </>
              ) : <Button title="העבר לארכיון" variant="danger" onPress={confirmArchive} />
            ) : null}
            <Button title="סגור" variant="secondary" onPress={onClose} />
          </ScrollView>
        ) : null}
      </SheetModal>
  );
}

function Comments({ issueId }: { issueId: string }) {
  const { session } = useSession();
  const isAdmin = useIsAdmin();
  const { colors } = useTheme();
  const names = memberNameMap(useIssueHouseMembers().data ?? []);
  const comments = useIssueComments(issueId);
  const add = useAddIssueComment(issueId);
  const del = useDeleteIssueComment(issueId);
  const [text, setText] = useState('');
  const send = () => {
    const body = text.trim();
    if (!body) return;
    Haptics.selectionAsync().catch(() => {});
    add.mutate({ id: newCommentId(), body });
    setText('');
  };
  return (
    <View style={{ gap: spacing.sm }}>
      <Text variant="label" muted>הערות</Text>
      {comments.isError ? <Text variant="small" muted>לא ניתן לטעון הערות כרגע</Text> : null}
      {(comments.data ?? []).map((c) => {
        const mine = c.author_id === session?.user.id;
        return (
          <View key={c.id} style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' }}>
            <Avatar name={names.get(c.author_id)} id={c.author_id} size={26} />
            <View style={{ flex: 1, backgroundColor: colors.surfaceAlt, borderRadius: radius.md, padding: spacing.sm, gap: 2 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text variant="small" style={{ fontWeight: '700' }}>{names.get(c.author_id) ?? 'דייר'}</Text>
                <Text variant="small" muted>{relativeTime(c.created_at)}</Text>
              </View>
              <Text>{c.body}</Text>
              {mine || isAdmin ? (
                <Pressable hitSlop={8} accessibilityLabel="מחק הערה" onPress={() => del.mutate(c.id)}>
                  <Text variant="small" muted>מחק</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        );
      })}
      <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-end' }}>
        <View style={{ flex: 1 }}>
          <Input value={text} onChangeText={setText} placeholder="הוסיפו הערה..." multiline maxLength={1000} />
        </View>
        <Button title="שלח" onPress={send} disabled={!text.trim()} style={{ paddingVertical: 12 }} />
      </View>
    </View>
  );
}

import { HouseHeader } from '@/features/house';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Platform, Pressable, View } from 'react-native';
import { Alert } from '@/lib/alert';
import Animated, { Extrapolation, interpolate, ReduceMotion, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { GestureDetector, ScrollView as GHScrollView, usePanGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { useScrollToTop } from 'expo-router';
import { useWebRowSwipe } from '@/components/gestures';
import { popScale, useListMotion, type ListMotion } from '@/theme/motion';
import { uuid } from '@/lib/uuid';
import * as Haptics from '@/lib/haptics';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, Chip, EmptyState, Input, Screen, Text, useScreenPadding } from '@/components/ui';
import { Avatar } from '@/components/Avatar';
import { shoppingCategoryLabels, shoppingStatusLabels } from '@/lib/labels';
import { useCurrentHouseId } from '@/lib/session';
import { radius, spacing, useTheme } from '@/theme';
import type { ShoppingCategory, ShoppingFavorite, ShoppingItem } from '@/types/database';
import {
  useAddItem, useClearBought, useDeleteItem, useMemberNames, useShoppingHistory, useShoppingItems,
  useToggleBought, useUpdateItem, useFavorites, useAddFavorite, useUpdateFavorite, useDeleteFavorite,
  type ShoppingFilter,
} from '@/features/shopping/hooks';
import {
  findFavorite, flatRows, groupByCategory, isDuplicateError, isInList, sortFavorites, suggestNames,
  type ShoppingRow,
} from '@/features/shopping/helpers';
import { ItemEditSheet } from '@/features/shopping/ItemEditSheet';
import { FavoritesSheet } from '@/features/shopping/FavoritesSheet';

const DUP_FAVORITE_MSG = 'הפריט כבר קיים ברשימת הקבועים';

function FavoriteChip({ fav, inList, onPress, onLongPress }: {
  fav: ShoppingFavorite; inList: boolean; onPress: () => void; onLongPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityRole="button"
      accessibilityLabel={inList ? `${fav.name}, כבר ברשימה` : `הוסף ${fav.name}`}
      style={{
        flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 36,
        borderRadius: radius.pill, paddingHorizontal: spacing.md, paddingVertical: 6, opacity: inList ? 0.5 : 1,
        borderWidth: 1, borderStyle: inList ? 'solid' : 'dashed', borderColor: colors.borderStrong,
      }}>
      <Ionicons name={inList ? 'checkmark' : 'add'} size={16} color={inList ? colors.textMuted : colors.text} />
      <Text variant="small" style={{ fontWeight: '600' }}>{fav.name}</Text>
      {fav.quantity ? <Text variant="small" muted>{fav.quantity}</Text> : null}
    </Pressable>
  );
}

const categories = Object.keys(shoppingCategoryLabels) as ShoppingCategory[];
const categoryIcon: Record<ShoppingCategory, keyof typeof Ionicons.glyphMap> = {
  groceries: 'nutrition-outline', cleaning: 'sparkles-outline', pharmacy: 'medkit-outline', other: 'pricetag-outline',
};
const filters: { key: ShoppingFilter; label: string }[] = [
  { key: 'all', label: 'הכל' },
  { key: 'pending', label: shoppingStatusLabels.pending },
  { key: 'bought', label: shoppingStatusLabels.bought },
];

function ItemRow({ item, motion, adderName, isFavorite, onToggle, onEdit, onDelete, onToggleFavorite }: {
  item: ShoppingItem; motion: ListMotion; adderName: string | undefined; isFavorite: boolean;
  onToggle: () => void; onEdit: () => void; onDelete: () => void; onToggleFavorite: () => void;
}) {
  const { colors } = useTheme();
  const bought = item.status === 'bought';
  // קו כתום שנמשך על השם כשמסמנים "נקנה", והעיגול קופץ. בטעינה הראשונה בלי אנימציה.
  const strike = useSharedValue(bought ? 1 : 0);
  const pop = useSharedValue(1);
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return; }
    strike.value = withTiming(bought ? 1 : 0, { duration: bought ? 420 : 200 });
    if (bought) pop.value = popScale(1.25);
  }, [bought, strike, pop]);
  const strikeStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: strike.value }] }));
  const popStyle = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));
  const confirmDelete = () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    Alert.alert('מחיקת פריט', `למחוק את "${item.name}"?`, [
      { text: 'ביטול', style: 'cancel' },
      { text: 'מחק', style: 'destructive', onPress: onDelete },
    ]);
  };
  // החלקה על הפריט: שמאלה = נקנה (או החזרה לרשימה), ימינה = מחיקה (עם אותו אישור כמו בפח).
  const x = useSharedValue(0);
  const rowW = useSharedValue(320);
  const armed = useSharedValue(0);
  const tick = () => { Haptics.selectionAsync().catch(() => {}); };
  // באתר: זיהוי החלקה שלא תופס את המגע, כדי שגלילה שמתחילה על פריט תעבוד תמיד
  const webSwipe = useWebRowSwipe(onToggle, confirmDelete);
  const swipe = usePanGesture({
    enabled: Platform.OS !== 'web',
    activeOffsetX: [-14, 14],
    failOffsetY: [-10, 10],
    onUpdate: (e) => {
      'worklet';
      x.set(e.translationX);
      const th = Math.min(110, rowW.get() * 0.3);
      const a = e.translationX <= -th ? -1 : e.translationX >= th ? 1 : 0;
      if (a !== armed.get()) { armed.set(a); if (a !== 0) scheduleOnRN(tick); }
    },
    onDeactivate: (e) => {
      'worklet';
      const th = Math.min(110, rowW.get() * 0.3);
      const t = e.translationX;
      if (t <= -th || (e.velocityX < -900 && t < -30)) scheduleOnRN(onToggle);
      else if (t >= th || (e.velocityX > 900 && t > 30)) scheduleOnRN(confirmDelete);
      armed.set(0);
      x.set(withSpring(0, { duration: 300, dampingRatio: 0.85, velocity: e.velocityX, reduceMotion: ReduceMotion.System }));
    },
  });
  const rowStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));
  const doneBg = useAnimatedStyle(() => ({ opacity: interpolate(x.get(), [-24, -4], [1, 0], Extrapolation.CLAMP) }));
  const delBg = useAnimatedStyle(() => ({ opacity: interpolate(x.get(), [4, 24], [0, 1], Extrapolation.CLAMP) }));
  const fill = { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, borderRadius: radius.lg, justifyContent: 'center', paddingHorizontal: spacing.lg } as const;

  return (
    <Animated.View entering={motion.entering} exiting={motion.exiting} layout={motion.layout}>
      <View onLayout={(e) => rowW.set(e.nativeEvent.layout.width)}>
        <Animated.View pointerEvents="none" style={[fill, { backgroundColor: colors.ink, alignItems: 'flex-start' }, doneBg]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
            <Ionicons name={bought ? 'arrow-undo' : 'checkmark'} size={20} color={colors.inkText} />
            <Text variant="label" style={{ color: colors.inkText }}>{bought ? 'החזר לרשימה' : 'נקנה'}</Text>
          </View>
        </Animated.View>
        <Animated.View pointerEvents="none" style={[fill, { backgroundColor: colors.danger, alignItems: 'flex-end' }, delBg]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
            <Ionicons name="trash-outline" size={20} color="#fff" />
            <Text variant="label" style={{ color: '#fff' }}>מחיקה</Text>
          </View>
        </Animated.View>
        {Platform.OS === 'web' ? (
          <View {...webSwipe}>
          <Animated.View style={[{
            backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.md, borderWidth: 1, borderColor: colors.border,
          }, rowStyle]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, opacity: bought ? 0.75 : 1 }}>
            <Pressable onPress={onToggle} hitSlop={8} accessibilityRole="checkbox" accessibilityLabel={item.name} accessibilityState={{ checked: bought }}>
              <Animated.View style={[{
                width: 28, height: 28, borderRadius: 14, borderWidth: 2, alignItems: 'center', justifyContent: 'center',
                borderColor: bought ? colors.ink : colors.borderStrong, backgroundColor: bought ? colors.ink : 'transparent',
              }, popStyle]}>
                {bought ? <Ionicons name="checkmark" size={18} color={colors.inkText} /> : null}
              </Animated.View>
            </Pressable>
            <Pressable onPress={onEdit} onLongPress={confirmDelete} accessibilityRole="button" accessibilityLabel={`עריכת ${item.name}`} style={{ flex: 1, gap: 2 }}>
              <View style={{ alignSelf: 'flex-start', maxWidth: '100%' }}>
                <Text variant="body" style={{ fontWeight: '600', color: bought ? colors.textMuted : colors.text }}>{item.name}</Text>
                <Animated.View pointerEvents="none" style={[{ position: 'absolute', start: -2, end: -2, top: '52%', height: 2, borderRadius: 1, backgroundColor: colors.primary, transformOrigin: 'right' } as object, strikeStyle]} />
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
                <Ionicons name={categoryIcon[item.category]} size={14} color={colors.textMuted} />
                <Text variant="small" muted>
                  {shoppingCategoryLabels[item.category]}{item.quantity ? ` · ${item.quantity}` : ''}
                </Text>
              </View>
            </Pressable>
            <Avatar name={adderName} id={item.added_by || item.id} size={24} />
            <Pressable
              onPress={onToggleFavorite}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={isFavorite ? 'הסר מהקבועים' : 'הוסף לקבועים'}
              accessibilityState={{ selected: isFavorite }}
              style={{ padding: spacing.xs }}>
              <Ionicons name={isFavorite ? 'star' : 'star-outline'} size={20} color={isFavorite ? colors.warning : colors.textMuted} />
            </Pressable>
            <Pressable onPress={confirmDelete} hitSlop={10} accessibilityLabel="מחק" style={{ padding: spacing.xs }}>
              <Ionicons name="trash-outline" size={20} color={colors.danger} />
            </Pressable>
            </View>
          </Animated.View>
          </View>
        ) : (
        <GestureDetector gesture={swipe}>
          <Animated.View collapsable={false} style={[{
            backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.md, borderWidth: 1, borderColor: colors.border,
          }, rowStyle]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, opacity: bought ? 0.75 : 1 }}>
            <Pressable onPress={onToggle} hitSlop={8} accessibilityRole="checkbox" accessibilityLabel={item.name} accessibilityState={{ checked: bought }}>
              <Animated.View style={[{
                width: 28, height: 28, borderRadius: 14, borderWidth: 2, alignItems: 'center', justifyContent: 'center',
                borderColor: bought ? colors.ink : colors.borderStrong, backgroundColor: bought ? colors.ink : 'transparent',
              }, popStyle]}>
                {bought ? <Ionicons name="checkmark" size={18} color={colors.inkText} /> : null}
              </Animated.View>
            </Pressable>
            <Pressable onPress={onEdit} onLongPress={confirmDelete} accessibilityRole="button" accessibilityLabel={`עריכת ${item.name}`} style={{ flex: 1, gap: 2 }}>
              <View style={{ alignSelf: 'flex-start', maxWidth: '100%' }}>
                <Text variant="body" style={{ fontWeight: '600', color: bought ? colors.textMuted : colors.text }}>{item.name}</Text>
                <Animated.View pointerEvents="none" style={[{ position: 'absolute', start: -2, end: -2, top: '52%', height: 2, borderRadius: 1, backgroundColor: colors.primary, transformOrigin: 'right' } as object, strikeStyle]} />
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
                <Ionicons name={categoryIcon[item.category]} size={14} color={colors.textMuted} />
                <Text variant="small" muted>
                  {shoppingCategoryLabels[item.category]}{item.quantity ? ` · ${item.quantity}` : ''}
                </Text>
              </View>
            </Pressable>
            <Avatar name={adderName} id={item.added_by || item.id} size={24} />
            <Pressable
              onPress={onToggleFavorite}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={isFavorite ? 'הסר מהקבועים' : 'הוסף לקבועים'}
              accessibilityState={{ selected: isFavorite }}
              style={{ padding: spacing.xs }}>
              <Ionicons name={isFavorite ? 'star' : 'star-outline'} size={20} color={isFavorite ? colors.warning : colors.textMuted} />
            </Pressable>
            <Pressable onPress={confirmDelete} hitSlop={10} accessibilityLabel="מחק" style={{ padding: spacing.xs }}>
              <Ionicons name="trash-outline" size={20} color={colors.danger} />
            </Pressable>
            </View>
          </Animated.View>
        </GestureDetector>
        )}
      </View>
    </Animated.View>
  );
}

export default function ShoppingScreen() {
  const pad = useScreenPadding();
  const { colors } = useTheme();
  const houseId = useCurrentHouseId();
  const [filter, setFilter] = useState<ShoppingFilter>('all');
  const [name, setName] = useState('');
  const [quantity, setQuantity] = useState('');
  const [category, setCategory] = useState<ShoppingCategory>('groceries');

  const { data: items, isLoading, error, refetch, isRefetching } = useShoppingItems(houseId, filter);
  const motion = useListMotion(!isLoading);
  const add = useAddItem();
  const toggle = useToggleBought();
  const del = useDeleteItem();
  const update = useUpdateItem();
  const clearBought = useClearBought();
  const [editing, setEditing] = useState<ShoppingItem | null>(null);
  const [favHint, setFavHint] = useState<string | null>(null);
  const { data: boughtItems } = useShoppingItems(houseId, 'bought');
  const { data: history } = useShoppingHistory(houseId);
  const { data: names } = useMemberNames(houseId);
  const { data: pendingItems } = useShoppingItems(houseId, 'pending');
  const { data: favData } = useFavorites(houseId);
  const addFav = useAddFavorite();
  const updateFav = useUpdateFavorite();
  const delFav = useDeleteFavorite();
  const [manageOpen, setManageOpen] = useState(false);
  const [manageEditId, setManageEditId] = useState<string | null>(null);
  const [favError, setFavError] = useState<string | null>(null);
  const favorites = useMemo(() => sortFavorites(favData ?? []), [favData]);
  const hasBought = (boughtItems?.length ?? 0) > 0;

  const onFavError = (e: unknown) => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    setFavError(isDuplicateError(e) ? DUP_FAVORITE_MSG : 'הפעולה נכשלה, נסו שוב');
  };
  const openManage = (editId: string | null) => { setFavError(null); setManageEditId(editId); setManageOpen(true); };

  const pressFavorite = (f: ShoppingFavorite) => {
    if (isInList(f, pendingItems ?? [])) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      setFavHint(`"${f.name}" כבר ברשימה`);
      return;
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setFavHint(null);
    add.mutate({ id: uuid(), name: f.name, quantity: f.quantity ?? undefined, category: f.category });
  };
  const toggleFavoriteOfItem = (it: ShoppingItem) => {
    Haptics.selectionAsync().catch(() => {});
    setFavError(null);
    const existing = findFavorite(it.name, favData ?? []);
    if (existing) { delFav.mutate(existing.id, { onError: onFavError }); return; }
    addFav.mutate(
      { id: uuid(), name: it.name, quantity: it.quantity, category: it.category },
      { onError: (e) => { onFavError(e); if (isDuplicateError(e)) Alert.alert('קבועים', DUP_FAVORITE_MSG); } },
    );
  };
  const listRef = useRef<FlatList<ShoppingRow>>(null);
  useScrollToTop(listRef);
  const suggestions = useMemo(() => suggestNames(history ?? [], name), [history, name]);
  const rows: ShoppingRow[] = useMemo(
    () => (filter === 'bought' ? flatRows(items ?? []) : groupByCategory(items ?? [])),
    [items, filter],
  );

  const confirmClear = () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    Alert.alert('ניקוי רשימה', 'למחוק את כל הפריטים שנקנו?', [
      { text: 'ביטול', style: 'cancel' },
      { text: 'נקה', style: 'destructive', onPress: () => clearBought.mutate() },
    ]);
  };

  const submit = () => {
    if (!name.trim()) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    add.mutate({ id: uuid(), name, quantity, category });
    setName('');
    setQuantity('');
  };

  return (
    <Screen style={pad}>
      <HouseHeader />
      <Text variant="title" style={{ marginBottom: spacing.md }}>קניות</Text>
      <FlatList
        ref={listRef}
        data={rows}
        keyExtractor={(r) => r.key}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ gap: spacing.sm, paddingBottom: spacing.xxl * 2 }}
        refreshing={isRefetching}
        onRefresh={() => { refetch(); }}
        ListHeaderComponent={
          <View style={{ gap: spacing.md, marginBottom: spacing.sm }}>
            <Card style={{ gap: spacing.md }}>
              <Input placeholder="מה צריך לקנות?" value={name} onChangeText={setName} onSubmitEditing={submit} returnKeyType="done" />
              {suggestions.length ? (
                <GHScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: spacing.sm }}>
                  {suggestions.map((sg) => (
                    <Chip key={sg.name} label={sg.name} onPress={() => { setName(sg.name); setCategory(sg.category); }} />
                  ))}
                </GHScrollView>
              ) : null}
              <Input placeholder="כמות (אופציונלי)" value={quantity} onChangeText={setQuantity} onSubmitEditing={submit} />
              <GHScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
                {categories.map((c) => (
                  <Chip key={c} label={shoppingCategoryLabels[c]} selected={category === c} onPress={() => setCategory(c)} />
                ))}
              </GHScrollView>
              <Button title="הוסף לרשימה" onPress={submit} disabled={!name.trim() || !houseId} />
              {add.isError ? <Text variant="small" style={{ color: colors.danger }}>ההוספה נכשלה, נסו שוב</Text> : null}
            </Card>
            <View style={{ gap: spacing.xs }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                <Text variant="label" muted>קבועים</Text>
                <GHScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ flex: 1 }} contentContainerStyle={{ gap: spacing.sm, alignItems: 'center' }}>
                  {favorites.length === 0 ? <Text variant="small" muted>סמנו כוכב ליד פריט כדי להוסיף אותו לקבועים</Text> : null}
                  {favorites.map((f) => (
                    <FavoriteChip
                      key={f.id}
                      fav={f}
                      inList={isInList(f, pendingItems ?? [])}
                      onPress={() => pressFavorite(f)}
                      onLongPress={() => { Haptics.selectionAsync().catch(() => {}); openManage(f.id); }}
                    />
                  ))}
                </GHScrollView>
                <Pressable onPress={() => openManage(null)} accessibilityRole="button" accessibilityLabel="ניהול קבועים" hitSlop={8}
                  style={{ paddingHorizontal: spacing.sm, paddingVertical: 6 }}>
                  <Text variant="small" style={{ fontWeight: '600', color: colors.primary }}>ניהול</Text>
                </Pressable>
              </View>
              {favHint ? <Text variant="small" muted>{favHint}</Text> : null}
              {favError && !manageOpen ? <Text variant="small" style={{ color: colors.danger }}>{favError}</Text> : null}
            </View>
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              {filters.map((f) => (
                <Chip key={f.key} label={f.label} selected={filter === f.key} onPress={() => setFilter(f.key)} />
              ))}
            </View>
            {hasBought ? (
              <Button title="נקה את מה שנקנה" variant="secondary" onPress={confirmClear} loading={clearBought.isPending} />
            ) : null}
          </View>
        }
        ListEmptyComponent={
          isLoading ? <Text muted style={{ textAlign: 'center', padding: spacing.xl }}>טוען…</Text>
            : error ? <EmptyState title="שגיאה בטעינה" hint="משכו למטה כדי לנסות שוב" />
            : <EmptyState title="הרשימה ריקה" hint="הוסיפו את הפריט הראשון למעלה" />
        }
        renderItem={({ item: row }) => row.type === 'header' ? (
          <Text variant="label" muted style={{ marginTop: spacing.sm }}>{shoppingCategoryLabels[row.category]}</Text>
        ) : (
          <ItemRow
            motion={motion}
            item={row.item}
            adderName={names?.[row.item.added_by]}
            isFavorite={!!findFavorite(row.item.name, favData ?? [])}
            onToggleFavorite={() => toggleFavoriteOfItem(row.item)}
            onEdit={() => setEditing(row.item)}
            onToggle={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
              toggle.mutate(row.item);
            }}
            onDelete={() => {
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
              del.mutate(row.item.id);
            }}
          />
        )}
      />
      {editing ? (
        <ItemEditSheet
          key={editing.id}
          item={editing}
          onClose={() => setEditing(null)}
          onSave={(p) => { update.mutate(p); setEditing(null); }}
        />
      ) : null}
      {manageOpen ? (
        <FavoritesSheet
          key={manageEditId ?? 'new'}
          favorites={favorites}
          initialEditId={manageEditId}
          error={favError}
          onClose={() => { setManageOpen(false); setFavError(null); }}
          onAdd={(v) => { setFavError(null); addFav.mutate({ id: uuid(), ...v }, { onError: onFavError }); }}
          onUpdate={(p) => { setFavError(null); updateFav.mutate(p, { onError: onFavError }); }}
          onDelete={(id) => delFav.mutate(id, { onError: onFavError })}
        />
      ) : null}
    </Screen>
  );
}

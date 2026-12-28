import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Button, Chip, Input } from '@/components/ui';
import { shoppingCategoryLabels } from '@/lib/labels';
import { spacing } from '@/theme';
import { OverlaySheet } from '@/components/sheet';
import type { ShoppingCategory, ShoppingItem } from '@/types/database';
import type { ItemPatch } from './hooks';

const categories = Object.keys(shoppingCategoryLabels) as ShoppingCategory[];

/** גיליון עריכת פריט, overlay בתוך המסך (לא Modal). */
export function ItemEditSheet({ item, onClose, onSave }: { item: ShoppingItem; onClose: () => void; onSave: (p: ItemPatch) => void }) {
  const [name, setName] = useState(item.name);
  const [quantity, setQuantity] = useState(item.quantity ?? '');
  const [category, setCategory] = useState<ShoppingCategory>(item.category);
  const save = () => {
    if (!name.trim()) return;
    onSave({ id: item.id, name: name.trim(), quantity: quantity.trim() || null, category });
  };
  return (
    <OverlaySheet title={'עריכת פריט'} onClose={onClose}>
      <Input label="שם" value={name} onChangeText={setName} onSubmitEditing={save} returnKeyType="done" autoFocus />
      <Input label="כמות" placeholder="אופציונלי" value={quantity} onChangeText={setQuantity} onSubmitEditing={save} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: spacing.sm }}>
        {categories.map((c) => (
          <Chip key={c} label={shoppingCategoryLabels[c]} selected={category === c} onPress={() => setCategory(c)} />
        ))}
      </ScrollView>
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <Button title="שמור" onPress={save} disabled={!name.trim()} style={{ flex: 1 }} />
        <Button title="ביטול" variant="secondary" onPress={onClose} style={{ flex: 1 }} />
      </View>
    </OverlaySheet>
  );
}

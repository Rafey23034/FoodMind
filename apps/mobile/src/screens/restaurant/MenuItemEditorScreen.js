import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, Switch, View } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import PartnerLayout from '@foodmind/ui/src/components/partner/PartnerLayout';
import AppButton from '@foodmind/ui/src/components/AppButton';
import AppInput from '@foodmind/ui/src/components/AppInput';
import AppText from '@foodmind/ui/src/components/AppText';
import { Chip, EmptyState, ui } from '@foodmind/ui/src/components/customer/ui';
import { selectMenuItems, selectMenuCategories } from '@foodmind/ui/src/redux/menuSlice';
import { archivePartnerMenuItem, savePartnerMenuItem } from '@foodmind/ui/src/redux/apiThunks';
import { getFoodPhoto } from '@foodmind/ui/src/data/foodPhotos';
import { confirmAction } from '@foodmind/ui/src/utils/confirm';
import { COLORS } from '@foodmind/ui/src/theme/colors';
import { RADIUS } from '@foodmind/ui/src/theme/spacing';

function SwitchRow({ title, detail, value, onValueChange }) {
  return <View style={ui.between}>
    <View style={ui.flex}><AppText style={ui.bold}>{title}</AppText>{detail ? <AppText variant="caption" color={COLORS.textSecondary}>{detail}</AppText> : null}</View>
    <Switch accessibilityLabel={title} value={value} onValueChange={onValueChange} trackColor={{ false: COLORS.border, true: COLORS.success }} thumbColor={COLORS.white} />
  </View>;
}

// Add or edit a dish. Changes are saved on the server (/partner/menu) and reach the customer menu once it confirms them.
export default function MenuItemEditorScreen({ navigation, route, hasPartnerTabs }) {
  const dispatch = useDispatch();
  const items = useSelector(selectMenuItems);
  const categories = useSelector(selectMenuCategories);
  const existing = items.find(item => item.id === route.params?.itemId);
  const [name, setName] = useState(existing?.name || '');
  const [category, setCategory] = useState(existing?.category || categories[0] || 'Burgers');
  const [newCategory, setNewCategory] = useState('');
  const [price, setPrice] = useState(existing ? String(existing.price) : '');
  const [description, setDescription] = useState(existing?.description || '');
  const [message, setMessage] = useState('');
  const [available, setAvailable] = useState(existing ? existing.available !== false : true);
  const [recommended, setRecommended] = useState(Boolean(existing?.recommended));
  const [saving, setSaving] = useState(false);
  const missing = Boolean(route.params?.itemId && !existing);

  async function save() {
    if (missing || saving) return;
    const amount = Number(price);
    // A typed category reuses an existing one when only the letter case differs ("burgers" -> "Burgers").
    const typed = newCategory.trim();
    const finalCategory = typed ? (categories.find(value => value.toLowerCase() === typed.toLowerCase()) || typed) : category;
    if (!name.trim() || !finalCategory || !Number.isInteger(amount) || amount <= 0) {
      setMessage('Enter an item name, a category, and a whole-rupee price above zero.');
      return;
    }
    setSaving(true);
    setMessage('');
    try {
      const result = await dispatch(savePartnerMenuItem({
        id: existing?.id, name: name.trim(), category: finalCategory, price: amount, description: description.trim(), available, recommended,
      }));
      if (!result.ok) { setMessage(result.error); return; }
      navigation.goBack();
    } finally { setSaving(false); }
  }
  const remove = () => confirmAction({
    title: `Delete ${existing.name}?`, message: 'Customers will no longer see this dish. Past orders keep their details.', confirmLabel: 'Delete',
    onConfirm: async () => { const result = await dispatch(archivePartnerMenuItem(existing.id)); if (result.ok) navigation.goBack(); else setMessage(result.error); },
  });
  const photo = getFoodPhoto(existing);

  return (
    <PartnerLayout navigation={navigation} title={route.params?.itemId ? 'Edit Item' : 'Add Menu Item'} hasTabs={hasPartnerTabs} error={message}
      right={existing ? <Pressable accessibilityRole="button" accessibilityLabel="Delete menu item" hitSlop={10} onPress={remove}><AppText variant="small" color={COLORS.danger} style={ui.bold}>Delete</AppText></Pressable> : null}
      footer={missing ? null : <AppButton title={saving ? 'Saving…' : existing ? 'Save Changes' : 'Add Item'} onPress={save} disabled={saving} />}>
      {missing ? <><EmptyState title="Item not found">This menu item is no longer on the menu.</EmptyState><AppButton title="Back to Menu" onPress={() => navigation.goBack()} /></> : <>
        <View style={styles.photoBox}>{photo ? <Image source={photo} style={styles.photo} /> : <AppText style={styles.emoji}>{existing?.symbol || 'Dish'}</AppText>}</View>
        <AppInput label="Item name" value={name} onValueChange={setName} placeholder="e.g. Cheese Burger" />
        <AppText variant="small" style={ui.bold}>Category</AppText>
        <View style={ui.wrap}>{categories.map(value => <Chip key={value} label={value} selected={!newCategory.trim() && category === value}
          onPress={() => { setCategory(value); setNewCategory(''); }} />)}</View>
        <AppInput label="Or add a new category" value={newCategory} onValueChange={setNewCategory} placeholder="e.g. Desserts" />
        <AppInput label="Price (Rs.)" value={price} onValueChange={value => setPrice(value.replace(/[^\d]/g, ''))} keyboardType="number-pad" placeholder="e.g. 850" />
        <AppInput label="Description" value={description} onValueChange={setDescription} multiline placeholder="Describe your dish" />
        <View style={ui.card}>
          <SwitchRow title="Available" detail="Customers can find and order this item" value={available} onValueChange={setAvailable} />
          <SwitchRow title="Recommended" detail="Appears in “Recommended for you” on Home" value={recommended} onValueChange={setRecommended} />
        </View>
      </>}
    </PartnerLayout>
  );
}

const styles = StyleSheet.create({
  photoBox: { height: 170, borderRadius: RADIUS.lg, borderWidth: 1, borderColor: COLORS.primaryBorder, backgroundColor: COLORS.primaryLight, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  photo: { width: '100%', height: '100%' },
  emoji: { fontSize: 35, lineHeight: 44 },
});

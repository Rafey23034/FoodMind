import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import * as ImagePicker from 'expo-image-picker';
import ScreenLayout from '../../components/customer/ScreenLayout';
import AppText from '../../components/AppText';
import AppInput from '../../components/AppInput';
import AppButton from '../../components/AppButton';
import { Notice, ui } from '../../components/customer/ui';
import { customerKey, saveProfile, selectCustomer } from '../../redux/customerSlice';
import { updateAccountProfile, uploadImage } from '../../redux/apiThunks';
import Icon from '../../components/Icon';
import { initials as toInitials } from '../../utils/format';
import { COLORS } from '../../theme/colors';

export default function EditProfileScreen({ navigation }) {
  const dispatch = useDispatch();
  const user = useSelector(state => state.auth.user);
  const { profile } = useSelector(selectCustomer);
  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [location, setLocation] = useState(profile.location || '');
  const [photo, setPhoto] = useState(user?.avatarUrl || profile.photo || null);
  const [message, setMessage] = useState('');
  const [picking, setPicking] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [passwordInfo, setPasswordInfo] = useState(false);
  const busy = picking || uploading;
  async function pickPhoto() {
    setPicking(true); setMessage('');
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.8 });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      setPhoto(asset.uri);
      setUploading(true);
      // The avatar is uploaded straight away; only the URL the server returns is saved with the profile.
      const uploaded = await dispatch(uploadImage('avatar', { uri: asset.uri, name: asset.fileName || 'avatar.jpg', mimeType: asset.mimeType || 'image/jpeg' }));
      if (!uploaded.ok) { setPhoto(user?.avatarUrl || profile.photo || null); setMessage(uploaded.error); return; }
      setPhoto(uploaded.image.url);
    } catch (error) {
      setPhoto(user?.avatarUrl || profile.photo || null);
      setMessage('Could not open that photo. Please choose another image.');
    } finally { setUploading(false); setPicking(false); }
  }
  async function save() {
    if (saving || busy) return;
    if (!name.trim()) { setMessage('Please enter your full name.'); return; }
    if (phone && !/^\+?[\d\s()-]{7,20}$/.test(phone)) { setMessage('Enter a valid phone number or leave it empty.'); return; }
    setSaving(true);
    try {
      const avatarUrl = /^https?:\/\//.test(photo || '') ? photo : undefined;
      const result = await dispatch(updateAccountProfile({ name: name.trim(), phone: phone.trim(), avatarUrl }));
      if (!result.ok) { setMessage(result.error); return; }
      dispatch(saveProfile({ userKey: customerKey(user), profile: { location: location.trim(), photo: avatarUrl || profile.photo || null } }));
      navigation.goBack();
    } finally { setSaving(false); }
  }
  const initials = toInitials(name);
  return <ScreenLayout navigation={navigation} title="Edit Profile" error={message} footer={<AppButton title={saving ? 'Saving…' : 'Save Changes'} onPress={save} disabled={busy || saving} />}>
    <Pressable style={styles.identity} onPress={pickPhoto} disabled={busy} accessibilityRole="button" accessibilityLabel="Change profile photo">
      <View style={styles.avatar}>{photo ? <Image source={{ uri: photo }} style={styles.photo} /> : <AppText variant="title" color={COLORS.primary}>{initials}</AppText>}<View style={styles.badge}><Icon name="edit" size={12} color={COLORS.white} /></View></View>
      <AppText variant="small" color={COLORS.primary} style={ui.bold}>{uploading ? 'Uploading photo…' : picking ? 'Opening photos...' : 'Change photo'}</AppText>
    </Pressable>
    <AppInput label="FULL NAME" value={name} onValueChange={setName} autoCapitalize="words" placeholder="Enter your name" />
    <AppInput label="EMAIL ADDRESS" value={user?.email || ''} editable={false} />
    <AppText variant="caption" color={COLORS.textSecondary}>Your sign-in email identifies your FoodMind account.</AppText>
    <AppInput label="PHONE NUMBER" value={phone} onValueChange={setPhone} keyboardType="phone-pad" placeholder="03XX XXXXXXX" />
    <AppInput label="CURRENT LOCATION" value={location} onValueChange={setLocation} placeholder="e.g. Johar Town, Lahore" />
    <Pressable style={[ui.card, ui.between]} onPress={() => setPasswordInfo(!passwordInfo)} accessibilityRole="button">
      <View style={ui.row}><Icon name="lock" size={15} /><AppText style={ui.bold}>Change password</AppText></View><AppText color={COLORS.textSecondary}>›</AppText>
    </Pressable>
    {passwordInfo ? <Notice icon="lock" title="Account security">Password changes will be available when account management is connected.</Notice> : null}
    <Notice title="Your FoodMind profile">Your name, phone and photo are saved to your FoodMind account. Your location stays on this device.</Notice>
  </ScreenLayout>;
}
const styles = StyleSheet.create({
  identity: { alignItems: 'center', gap: 12, paddingVertical: 22 },
  avatar: { width: 104, height: 104, borderRadius: 52, borderWidth: 2, borderColor: COLORS.primary, backgroundColor: COLORS.primaryLight, justifyContent: 'center', alignItems: 'center' },
  photo: { width: 100, height: 100, borderRadius: 50 },
  initials: { fontSize: 32, lineHeight: 42, color: COLORS.primary, fontWeight: '700' },
  badge: { position: 'absolute', bottom: 0, right: 0, width: 28, height: 28, borderRadius: 14, backgroundColor: COLORS.primary, justifyContent: 'center', alignItems: 'center' },
});

import React, { useState } from 'react';
import { Pressable, Switch, View } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import ScreenLayout from '@foodmind/ui/src/components/customer/ScreenLayout';
import AppText from '@foodmind/ui/src/components/AppText';
import AppButton from '@foodmind/ui/src/components/AppButton';
import { ui } from '@foodmind/ui/src/components/customer/ui';
import { signOut } from '@foodmind/ui/src/redux/session';
import { selectCustomer } from '@foodmind/ui/src/redux/customerSlice';
import { saveCustomerSettings } from '@foodmind/ui/src/redux/apiThunks';
import { selectUserAddresses } from '@foodmind/ui/src/redux/addressesSlice';
import { useCustomerPreview } from '@foodmind/ui/src/navigation/PreviewContext';
import { routes } from '@foodmind/ui/src/navigation/routes';
import { confirmLogout } from '@foodmind/ui/src/utils/confirm';
import { plural } from '@foodmind/ui/src/utils/format';
import { COLORS } from '@foodmind/ui/src/theme/colors';

export default function SettingsScreen({ navigation }) {
  const dispatch = useDispatch();
  const preview = useCustomerPreview();
  const user = useSelector(state => state.auth.user);
  const saved = useSelector(selectUserAddresses);
  const settings = useSelector(selectCustomer).settings;
  const [error, setError] = useState('');
  // Preferences are saved on the account (GET/PATCH /account/settings); the switch moves only after the server accepts the change.
  async function toggleNotifications(value) {
    setError('');
    const result = await dispatch(saveCustomerSettings({ notificationsEnabled: value }));
    if (!result.ok) setError(result.error);
  }
  return (
    <ScreenLayout navigation={navigation} title="Settings" error={error}>
      <AppText variant="caption" color={COLORS.textSecondary} style={ui.bold}>ACCOUNT</AppText>
      <View style={ui.card}>
        <AppText variant="small" color={COLORS.textSecondary}>Signed in as</AppText>
        <AppText style={ui.bold}>{user?.email || ''}</AppText>
      </View>
      <Pressable style={[ui.card, ui.between]} onPress={() => navigation.navigate(routes.ADDRESSES)} accessibilityRole="button">
        <View><AppText style={ui.bold}>Saved Addresses</AppText><AppText variant="small" color={COLORS.textSecondary}>{plural(saved.length, 'address', 'addresses')} saved</AppText></View>
        <AppText color={COLORS.textSecondary}>›</AppText>
      </Pressable>
      <View style={[ui.card, ui.between]}>
        <View style={ui.flex}><AppText style={ui.bold}>Order notifications</AppText><AppText variant="small" color={COLORS.textSecondary}>Saved to your account</AppText></View>
        <Switch value={settings?.notificationsEnabled ?? true} onValueChange={toggleNotifications} trackColor={{ true: COLORS.success }} accessibilityLabel="Order notifications" />
      </View>
      <View style={ui.card}>
        <AppText style={ui.bold}>Payment method</AppText>
        <AppText variant="small" color={COLORS.textSecondary}>Cash on Delivery</AppText>
      </View>
      <AppText variant="caption" color={COLORS.textSecondary} style={ui.bold}>ABOUT</AppText>
      <View style={ui.card}>
        <AppText variant="small" color={COLORS.textSecondary}>Your orders, addresses, favourites and settings are stored on your FoodMind account. FoodMind does not collect card details.</AppText>
      </View>
      {!preview ? <AppButton title="Log Out" icon="logout" variant="outline" onPress={() => confirmLogout(() => dispatch(signOut()))} /> : null}
    </ScreenLayout>
  );
}

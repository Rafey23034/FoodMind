import React from 'react';
import { useDispatch } from 'react-redux';
import ProfileScreen from './ProfileScreen';
import { signOut } from '@foodmind/ui/src/redux/session';
import { routes } from '@foodmind/ui/src/navigation/routes';
import { confirmLogout } from '@foodmind/ui/src/utils/confirm';

// The Profile tab root. Order history lives in the profile; Cart has its own bottom tab.
const DESTINATIONS = {
  orders: routes.ORDERS, addresses: routes.ADDRESSES, settings: routes.SETTINGS, edit_profile: routes.EDIT_PROFILE,
  reviews: routes.MY_REVIEWS, rewards: routes.REWARDS, help: routes.HELP_SUPPORT,
};

export default function MenuScreen({ navigation }) {
  const dispatch = useDispatch();
  function handleMenuItem(id) {
    if (id === 'logout') confirmLogout(() => dispatch(signOut()));
    else if (DESTINATIONS[id]) navigation.navigate(DESTINATIONS[id]);
  }
  return <ProfileScreen navigation={navigation} onItemPress={handleMenuItem} />;
}

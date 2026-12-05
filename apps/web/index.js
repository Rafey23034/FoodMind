import '@expo/metro-runtime';
import React from 'react';
import { registerRootComponent } from 'expo';
import { StyleSheet, View } from 'react-native';
import { COLORS } from '@foodmind/ui';
import App from '@foodmind/mobile/src/App';

function WebApp() {
  return <View style={styles.page}>
    <View style={styles.app}><App /></View>
  </View>;
}

const styles = StyleSheet.create({
  page: { flex: 1, minHeight: 0, alignItems: 'center', backgroundColor: COLORS.inputBackground },
  app: { flex: 1, minHeight: 0, width: '100%', maxWidth: 960, backgroundColor: COLORS.background },
});

// Explicit opt-out keeps the former browser layout available during rollout.
const Entry = process.env.EXPO_PUBLIC_WEB_DESKTOP_ENABLED === 'false' ? WebApp : require('./src/Desktop').default;
registerRootComponent(Entry);

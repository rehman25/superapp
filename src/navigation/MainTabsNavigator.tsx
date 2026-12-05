// navigation/MainTabsNavigator.tsx — bottom tabs:
// Home · Profile · [Scan & Pay] · VAS · Lifestyle, with Scan & Pay as a raised blue circle in the
// middle that opens the scanner. Profile is the personal-information screen; My Account and
// Marketplace are pushed screens.

import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { createBottomTabNavigator, BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon, { IconName } from '../components/Icon';
import HomeScreen from '../screens/app/HomeScreen';
import ProfileScreen from '../screens/app/ProfileScreen';
import PayScreen from '../screens/app/PayScreen';
import RewardsScreen from '../screens/app/RewardsScreen';
import LifestyleScreen from '../screens/app/LifestyleScreen';
import { colors } from '../theme';
import type { AppTabParamList } from './types';
import { useT } from '../i18n';

const Tab = createBottomTabNavigator<AppTabParamList>();

const BLUE = '#1E6BFF';
const GREY = '#6B7280';

const TABS: Record<keyof AppTabParamList, { label: string; icon: IconName; activeIcon: IconName }> = {
  Home: { label: 'Home', icon: 'home', activeIcon: 'homeFill' },
  Profile: { label: 'Profile', icon: 'user', activeIcon: 'userFill' },
  Pay: { label: 'Scan & Pay', icon: 'qr', activeIcon: 'qr' },
  VAS: { label: 'VAS', icon: 'gift', activeIcon: 'gift' },
  Lifestyle: { label: 'Lifestyle', icon: 'heart', activeIcon: 'heartFill' },
};

function AppTabBar({ state, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const t = useT();
  const bottomInset = Math.max(insets.bottom, 8);
  return (
    <View style={[styles.bar, { paddingBottom: bottomInset }]}>
      {state.routes.map((route, index) => {
        const focused = state.index === index;
        const tab = TABS[route.name as keyof AppTabParamList];
        const onPress = () => {
          const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!focused && !event.defaultPrevented) {
            navigation.navigate(route.name, route.params);
          }
        };
        if (route.name === 'Pay') {
          // the centre button IS the scanner: it opens the camera (the Pay tab's own screen is
          // still reachable from Home → Quick Actions "See All")
          const openScanner = () => navigation.getParent()?.navigate('ScanQr' as never);
          return (
            <Pressable key={route.key} style={styles.item} onPress={openScanner} accessibilityRole="button" accessibilityLabel="Scan & Pay">
              <View style={styles.centerRing}>
                <View style={styles.centerCircle}>
                  <Icon name="qr" size={26} color={colors.onPrimary} strokeWidth={2.2} />
                </View>
              </View>
              <Text style={[styles.label, styles.centerLabel]} numberOfLines={1}>
                {t(tab.label)}
              </Text>
            </Pressable>
          );
        }
        const color = focused ? BLUE : GREY;
        return (
          <Pressable
            key={route.key}
            style={styles.item}
            onPress={onPress}
            accessibilityRole="button"
            accessibilityState={focused ? { selected: true } : {}}
            accessibilityLabel={t(tab.label)}>
            <Icon name={focused ? tab.activeIcon : tab.icon} size={24} color={color} strokeWidth={1.9} />
            <Text style={[styles.label, { color }]} numberOfLines={1}>
              {t(tab.label)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function MainTabsNavigator() {
  return (
    <Tab.Navigator tabBar={props => <AppTabBar {...props} />} screenOptions={{ headerShown: false }}>
      <Tab.Screen name="Home" component={HomeScreen} />
      <Tab.Screen name="Profile" component={ProfileScreen} />
      <Tab.Screen name="Pay" component={PayScreen} options={{ title: 'Scan & Pay' }} />
      <Tab.Screen name="VAS" component={RewardsScreen} options={{ title: 'VAS' }} />
      <Tab.Screen name="Lifestyle" component={LifestyleScreen} />
    </Tab.Navigator>
  );
}

const CIRCLE = 58;
const RING = 5;

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    backgroundColor: colors.surface,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderSubtle,
    shadowColor: '#0B1F4B',
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: -4 },
    elevation: 12,
  },
  item: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 6, gap: 3 },
  label: { fontSize: 10.5, fontWeight: '700' },
  // the raised Scan & Pay button: blue disc with a white ring, lifted above the bar
  centerRing: {
    width: CIRCLE + RING * 2,
    height: CIRCLE + RING * 2,
    borderRadius: (CIRCLE + RING * 2) / 2,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -(CIRCLE / 2 + RING + 4),
    marginBottom: -2,
  },
  centerCircle: {
    width: CIRCLE,
    height: CIRCLE,
    borderRadius: CIRCLE / 2,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: BLUE,
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 6,
  },
  centerLabel: { color: BLUE },
});

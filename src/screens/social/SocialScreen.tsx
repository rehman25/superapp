// screens/social/SocialScreen.tsx — AppO Social, the discovery mini app opened from Home.
// Its own bottom bar follows the client's design: Discover · Your Merchants · Scan & Pay (raised)
// · Collection · Profile. A tab is mounted the first time it is opened and then kept alive behind
// `display: none`, so switching is instant and keeps its scroll position.

import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import Icon, { IconName } from '../../components/Icon';
import { useAppDispatch, useAppSelector } from '../../store';
import { adoptCountry, hydrateDiscover, loadDiscoverFromDevice } from '../../store/discoverSlice';
import { countryFromPhone } from '../../data/discover';
import type { AppStackParamList } from '../../navigation/types';
import { BLUE, NAVY, SOCIAL_BAR_H, SOCIAL_BG } from './ui';
import DiscoverTab from './DiscoverTab';
import MerchantsTab from './MerchantsTab';
import CollectionTab from './CollectionTab';
import ProfileTab from './ProfileTab';

type Props = NativeStackScreenProps<AppStackParamList, 'Social'>;
type TabKey = 'discover' | 'merchants' | 'collection' | 'profile';

const TABS: { key: TabKey; icon: IconName; iconOn: IconName; label: string }[] = [
  { key: 'discover', icon: 'home', iconOn: 'homeFill', label: 'Discover' },
  { key: 'merchants', icon: 'storeFront', iconOn: 'storeFront', label: 'Your Merchants' },
  { key: 'collection', icon: 'bookmark', iconOn: 'bookmarkFill', label: 'Collection' },
  { key: 'profile', icon: 'user', iconOn: 'userFill', label: 'Profile' },
];

export default function SocialScreen({ navigation, route }: Props) {
  const insets = useSafeAreaInsets();
  const dispatch = useAppDispatch();
  const loaded = useAppSelector(s => s.discover.loaded);
  const chosen = useAppSelector(s => s.discover.chosen);
  const phone = useAppSelector(s => s.session.user?.phone);
  const [tab, setTab] = useState<TabKey>(route.params?.tab || 'discover');
  const [seen, setSeen] = useState<TabKey[]>([route.params?.tab || 'discover']);

  const open = useCallback((t: TabKey) => {
    setTab(t);
    setSeen(s => (s.includes(t) ? s : [...s, t]));
  }, []);

  // keyed on the params object, not `tab`: navigating to Social with the same tab value again
  // ("See all" from Discover after the bar was used) still hands a new params object over
  useEffect(() => {
    if (route.params?.tab) open(route.params.tab);
  }, [route.params, open]);

  // the device copy (country, follows, saved) once per app run
  useEffect(() => {
    if (!loaded) loadDiscoverFromDevice().then(d => dispatch(hydrateDiscover(d)));
  }, [loaded, dispatch]);

  // Open Social on the customer's own country. Every list here is country-filtered server-side, so
  // a wrong default shows an empty app to a real customer. Skipped once they pick one themselves.
  useEffect(() => {
    if (!loaded || chosen) return;
    const c = countryFromPhone(phone);
    if (c) dispatch(adoptCountry(c));
  }, [loaded, chosen, phone, dispatch]);

  return (
    <View style={styles.root}>
      <View style={{ flex: 1 }}>
        {seen.includes('discover') ? <Pane on={tab === 'discover'}><DiscoverTab /></Pane> : null}
        {seen.includes('merchants') ? <Pane on={tab === 'merchants'}><MerchantsTab /></Pane> : null}
        {seen.includes('collection') ? <Pane on={tab === 'collection'}><CollectionTab /></Pane> : null}
        {seen.includes('profile') ? <Pane on={tab === 'profile'}><ProfileTab /></Pane> : null}
      </View>

      <View style={[styles.bar, { paddingBottom: insets.bottom + 6 }]}>
        {TABS.slice(0, 2).map(t => (
          <BarItem key={t.key} t={t} on={tab === t.key} onPress={() => open(t.key)} />
        ))}
        <TouchableOpacity style={styles.item} onPress={() => navigation.navigate('ScanQr')} accessibilityLabel="Scan & Pay">
          <View style={styles.scanRing}>
            <View style={styles.scan}>
              <Icon name="qrFill" size={26} color="#FFFFFF" />
            </View>
          </View>
          <Text style={[styles.label, { color: BLUE }]} numberOfLines={1}>Scan & Pay</Text>
        </TouchableOpacity>
        {TABS.slice(2).map(t => (
          <BarItem key={t.key} t={t} on={tab === t.key} onPress={() => open(t.key)} />
        ))}
      </View>
    </View>
  );
}

/** a mounted tab; a hidden pane keeps its state but skips layout */
function Pane({ on, children }: { on: boolean; children: React.ReactNode }) {
  return (
    <View style={on ? styles.pane : styles.paneOff} pointerEvents={on ? 'auto' : 'none'}>
      {children}
    </View>
  );
}

const BarItem = React.memo(function BarItem({ t, on, onPress }: { t: { icon: IconName; iconOn: IconName; label: string }; on: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity style={styles.item} onPress={onPress} accessibilityLabel={t.label}>
      <Icon name={on ? t.iconOn : t.icon} size={24} color={on ? BLUE : '#98A0B3'} strokeWidth={2} />
      <Text style={[styles.label, on && { color: BLUE, fontWeight: '800' }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
        {t.label}
      </Text>
    </TouchableOpacity>
  );
});

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: SOCIAL_BG },
  pane: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
  paneOff: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, display: 'none' },
  bar: { flexDirection: 'row', alignItems: 'flex-end', backgroundColor: '#FFFFFF', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#E4E9F4', paddingTop: 8 },
  item: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: 3, paddingBottom: 2 },
  label: { fontSize: 10.5, fontWeight: '600', color: '#98A0B3' },
  // the raised Scan & Pay button of the design
  scanRing: { width: 66, height: 66, borderRadius: 33, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', marginTop: -34, marginBottom: -2 },
  scan: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: NAVY,
    shadowOpacity: 0.32,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 6,
  },
});

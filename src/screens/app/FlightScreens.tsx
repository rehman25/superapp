// screens/app/FlightScreens.tsx — AppO Travel · Flights on the travel API (services/travel.ts, the same host + login as Hotels).
//
//   FlightSearch (Travel {tab:'flights'})  from · to (IATA, optional) · travel date · travelers
//   FlightResults {from, to, date, travelers}   GET /travel/flights → cheapest first
//   FlightReview {flight, date, travelers}       traveler + contact → POST /travel/book (charges the AppO account)
//   FlightDone {flight, date, travelers, ref, amount, currency, status?, xp?}
//
// The flow and the book body are the travel web portal's (D:/apppay-travel `TravelService.tsx`): per-person price,
// amount = price × travelers, quantity = travelers, payment_method "wallet". Styled with the hotel screens' own pieces,
// so both travel modules look like the app (golden rule). A booking is only called booked when the server says so.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, FlatList, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StackActions, useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import Icon from '../../components/Icon';
import PrimaryButton from '../../components/PrimaryButton';
import { showAlert } from '../../components/AppModal';
import { shadow } from '../../components/ui';
import { spacing } from '../../theme';
import { useAppSelector } from '../../store';
import { travelTab } from '../../data/travel';
import { useT } from '../../i18n';
import { shareReceiptImage } from '../../utils/shareReceipt';
import * as travel from '../../services/travel';
import type { Flight } from '../../services/travel';
import {
  TRAVEL_COLORS,
  TRAVEL_DATES,
  TravelBar as Bar,
  travelErrText as errText,
  TravelLoading as Loading,
  TravelProblem as Problem,
  TravelStepper as Stepper,
  travelStyles as s,
} from './HotelScreens';

const { NAVY, BLUE, BG, GREY } = TRAVEL_COLORS;
const { DAY, WD, MON } = TRAVEL_DATES;
const MAX_TRAVELERS = 9;

const iata = (v: string) => v.replace(/[^a-zA-Z]/g, '').slice(0, 3).toUpperCase();
const stopsText = (f: Flight, t: (k: string, v?: Record<string, string | number>) => string) =>
  f.stops === 0 ? t('Nonstop') : f.stops ? t('{n} stop(s)', { n: f.stops }) : '';

/* ================================================================== 1 · Search */

export function FlightSearchScreen() {
  const navigation = useNavigation<any>();
  const t = useT();
  const def = travelTab('flights');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const tomorrow = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return new Date(d.getTime() + DAY);
  }, []);
  const days = useMemo(() => Array.from({ length: 120 }, (_, i) => new Date(tomorrow.getTime() + i * DAY)), [tomorrow]);
  const [date, setDate] = useState(days[0]);
  const [travelers, setTravelers] = useState(1);

  return (
    <SafeAreaView style={s.safe} edges={['top', 'bottom']}>
      <Bar
        title={t(def.label)}
        right={
          <TouchableOpacity style={s.barBtn} onPress={() => navigation.navigate('HotelBookings', { tab: 'flights' })} accessibilityLabel={t('My bookings')}>
            <Icon name="calendar" size={20} color={NAVY} />
          </TouchableOpacity>
        }
      />
      <ScrollView contentContainerStyle={s.pad} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <View style={s.hero}>
          <View style={[s.heroShade, { backgroundColor: NAVY }]} />
          <View style={s.heroText}>
            <Icon name="planeFill" size={26} color="#FFFFFF" />
            <Text style={[s.heroTitle, { marginTop: spacing.s }]}>{t('Find your flight')}</Text>
            <Text style={s.heroSub}>{t('Live fares, paid from your AppO account.')}</Text>
          </View>
        </View>

        <Text style={s.section}>{t('Route')}</Text>
        <View style={[s.card, shadow.card, { paddingVertical: spacing.s }]}>
          <View style={s.fieldRow}>
            <Icon name="plane" size={20} color={BLUE} />
            <View style={{ flex: 1 }}>
              <Text style={s.fieldLabel}>{t('From (airport code)')}</Text>
              <TextInput
                value={from}
                onChangeText={v => setFrom(iata(v))}
                placeholder={t('Any, e.g. PTY')}
                placeholderTextColor="#9AA3B5"
                autoCapitalize="characters"
                autoCorrect={false}
                maxLength={3}
                style={[s.fieldVal, { paddingVertical: 2, paddingHorizontal: 0 }]}
              />
            </View>
            <TouchableOpacity
              onPress={() => {
                setFrom(to);
                setTo(from);
              }}
              hitSlop={8}
              accessibilityLabel={t('Swap')}>
              <Icon name="rotate" size={20} color={BLUE} />
            </TouchableOpacity>
          </View>
          <View style={[s.fieldRow, s.line]}>
            <Icon name="location" size={20} color={BLUE} />
            <View style={{ flex: 1 }}>
              <Text style={s.fieldLabel}>{t('To (airport code)')}</Text>
              <TextInput
                value={to}
                onChangeText={v => setTo(iata(v))}
                placeholder={t('Any, e.g. LIM')}
                placeholderTextColor="#9AA3B5"
                autoCapitalize="characters"
                autoCorrect={false}
                maxLength={3}
                style={[s.fieldVal, { paddingVertical: 2, paddingHorizontal: 0 }]}
              />
            </View>
          </View>
        </View>

        <Text style={s.section}>{t('Travel date')}</Text>
        <FlatList
          horizontal
          data={days}
          keyExtractor={d => String(d.getTime())}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: spacing.s, paddingVertical: 2 }}
          initialNumToRender={8}
          renderItem={({ item }) => {
            const on = item.getTime() === date.getTime();
            return (
              <TouchableOpacity style={[s.dayChip, on && s.dayChipOn]} onPress={() => setDate(item)} activeOpacity={0.8}>
                <Text style={[s.dayWd, on && s.dayOn]}>{WD[item.getDay()]}</Text>
                <Text style={[s.dayNum, on && s.dayOn]}>{item.getDate()}</Text>
                <Text style={[s.dayWd, on && s.dayOn]}>{MON[item.getMonth()]}</Text>
              </TouchableOpacity>
            );
          }}
        />

        <View style={[s.card, shadow.card, s.rowBetween, { marginTop: spacing.m, paddingVertical: spacing.m }]}>
          <View>
            <Text style={s.fieldLabel}>{t('Travelers')}</Text>
            <Text style={s.fieldVal}>{t('{n} traveler(s)', { n: travelers })}</Text>
          </View>
          <Stepper value={travelers} min={1} max={MAX_TRAVELERS} onChange={setTravelers} />
        </View>

        <View style={{ marginTop: spacing.xl }}>
          <PrimaryButton
            title={t('Search flights')}
            onPress={() => navigation.navigate('FlightResults', { from, to, date: travel.ymd(date), travelers })}
          />
        </View>
        <Text style={s.note}>{t('Leave a city empty to see every flight.')}</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

/* ================================================================== 2 · Results */

export function FlightResultsScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const t = useT();
  const { from, to, date, travelers } = route.params as { from: string; to: string; date: string; travelers: number };
  const [list, setList] = useState<Flight[] | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const run = useCallback(async () => {
    setList(null);
    setErr(null);
    try {
      const found = await travel.flights(from, to);
      setList([...found].sort((a, b) => (Number(a.price) || 0) - (Number(b.price) || 0)));
    } catch (e) {
      setErr(errText(e));
    }
  }, [from, to]);

  useEffect(() => {
    run();
  }, [run]);

  const title = from || to ? `${from || t('Any')} → ${to || t('Any')}` : t('All flights');

  return (
    <SafeAreaView style={s.safe} edges={['top', 'bottom']}>
      <Bar title={title} />
      <View style={s.queryLine}>
        <Text style={s.queryText} numberOfLines={1}>
          {travel.prettyDate(date)} · {t('{n} traveler(s)', { n: travelers })}
        </Text>
      </View>
      {err ? (
        <View style={s.pad}>
          <Problem text={err} onRetry={run} />
        </View>
      ) : !list ? (
        <Loading text={t('Finding flights…')} />
      ) : !list.length ? (
        <View style={s.pad}>
          <Problem text={t('No flights found for this route. Try other cities or leave one empty.')} />
        </View>
      ) : (
        <FlatList
          data={list}
          keyExtractor={f => f.id}
          contentContainerStyle={{ paddingHorizontal: spacing.base, paddingBottom: spacing.giant }}
          ListHeaderComponent={<Text style={[s.count, { marginVertical: spacing.s }]}>{t('{n} flights', { n: list.length })}</Text>}
          renderItem={({ item }) => (
            <FlightCard
              flight={item}
              travelers={travelers}
              onPress={() => navigation.navigate('FlightReview', { flight: item, date, travelers })}
            />
          )}
        />
      )}
    </SafeAreaView>
  );
}

const FlightCard = React.memo(function FlightCard({ flight: f, travelers, onPress }: { flight: Flight; travelers: number; onPress?: () => void }) {
  const t = useT();
  const cur = f.currency || 'USD';
  return (
    <TouchableOpacity style={[s.card, shadow.card, { paddingVertical: spacing.base, marginBottom: spacing.ms }]} onPress={onPress} disabled={!onPress} activeOpacity={0.85}>
      <View style={s.rowBetween}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.s, flex: 1 }}>
          <View style={s.payIcon}>
            <Icon name="planeFill" size={20} color={BLUE} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.optName} numberOfLines={1}>{f.airline || t('Flight')}</Text>
            <Text style={s.taxNote}>{f.flight_num || ''}</Text>
          </View>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={s.fromPrice}>{travel.money(f.price, cur)}</Text>
          <Text style={s.taxNote}>{t('per person')}</Text>
        </View>
      </View>
      <View style={[s.rowBetween, { marginTop: spacing.m }]}>
        <View>
          <Text style={s.timeVal}>{f.dep || '—'}</Text>
          <Text style={s.taxNote}>{f.from || ''}</Text>
        </View>
        <View style={{ alignItems: 'center', flex: 1, paddingHorizontal: spacing.s }}>
          <Text style={s.taxNote}>{f.duration || ''}</Text>
          <View style={{ height: 1.5, alignSelf: 'stretch', backgroundColor: '#D5DDEC', marginVertical: 4 }} />
          <Text style={[s.taxNote, f.stops === 0 && { color: '#16955A', fontWeight: '800' }]}>{stopsText(f, t)}</Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={s.timeVal}>{f.arr || '—'}</Text>
          <Text style={s.taxNote}>{f.to || ''}</Text>
        </View>
      </View>
      {travelers > 1 ? (
        <Text style={[s.taxNote, { marginTop: spacing.s }]}>
          {t('{n} travelers · {total}', { n: travelers, total: travel.money((Number(f.price) || 0) * travelers, cur) })}
        </Text>
      ) : null}
    </TouchableOpacity>
  );
});

/* ================================================================== 3 · Review + pay */

export function FlightReviewScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const t = useT();
  const { flight, date, travelers } = route.params as { flight: Flight; date: string; travelers: number };
  const user = useAppSelector(st => st.session.user);
  const profile = useAppSelector(st => st.auth.profile);
  const [name, setName] = useState((user?.full_name || profile?.cust_name || '').trim());
  const [email, setEmail] = useState(user?.email || profile?.primary_mail_addr || '');
  const [phone, setPhone] = useState(user?.phone || (profile?.primary_mobile_num ? `${profile.phn_no_cc || ''}${profile.primary_mobile_num}` : ''));
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState(false);

  const cur = flight.currency || 'USD';
  const unit = Number(flight.price) || 0;
  const total = Math.round(unit * travelers * 100) / 100;
  const badName = name.trim().length < 3;
  const badEmail = !!email.trim() && !/^\S+@\S+\.\S+$/.test(email.trim());
  const invalid = badName || badEmail;

  function ask() {
    setShown(true);
    if (invalid) return;
    showAlert(
      t('Confirm booking'),
      t('{amount} will be charged to your AppO account for {flight}, {route} on {date}.', {
        amount: travel.money(total, cur),
        flight: [flight.airline, flight.flight_num].filter(Boolean).join(' '),
        route: `${flight.from || ''} → ${flight.to || ''}`,
        date: travel.prettyDate(date),
      }),
      [
        { text: t('Cancel'), style: 'cancel' },
        { text: t('Pay & book'), onPress: pay },
      ],
    );
  }

  async function pay() {
    setBusy(true);
    try {
      const r = await travel.bookService({
        service_type: 'flights',
        item_id: flight.id,
        amount: total,
        currency: cur,
        traveler_name: name.trim(),
        traveler_email: email.trim() || undefined,
        traveler_phone: phone.trim() || undefined,
        travelers,
        quantity: travelers,
        travel_date: date,
      });
      // no awardXp here: /travel/book awards the XP itself (1 XP per $1), a second award would count it twice
      navigation.dispatch(
        StackActions.replace('FlightDone', {
          flight,
          date,
          travelers,
          ref: r.ref,
          amount: Number(r.booking.amount ?? total) || total,
          currency: r.booking.currency || cur,
          status: r.booking.status,
          xp: r.xp,
        }),
      );
    } catch (e) {
      showAlert(t('Booking not completed'), errText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={s.safe} edges={['top', 'bottom']}>
      <Bar title={t('Review & pay')} />
      <ScrollView contentContainerStyle={s.pad} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <FlightCard flight={flight} travelers={1} />
        <View style={[s.card, shadow.card, { paddingVertical: spacing.m }]}>
          <View style={s.billRow}>
            <Text style={s.billKey}>{t('Date')}</Text>
            <Text style={s.billVal}>{travel.prettyDate(date)}</Text>
          </View>
          <View style={s.billRow}>
            <Text style={s.billKey}>{t('Fare per person')}</Text>
            <Text style={s.billVal}>{travel.money(unit, cur)}</Text>
          </View>
          <View style={s.billRow}>
            <Text style={s.billKey}>{t('Travelers')}</Text>
            <Text style={s.billVal}>× {travelers}</Text>
          </View>
          <View style={[s.billRow, s.billTotal]}>
            <Text style={s.billTotalKey}>{t('Total')}</Text>
            <Text style={s.billTotalVal}>{travel.money(total, cur)}</Text>
          </View>
        </View>

        <Text style={s.section}>{t('Lead traveler')}</Text>
        <View style={[s.card, shadow.card, { paddingVertical: spacing.m }]}>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder={t('Full name, as on the passport')}
            placeholderTextColor="#9AA3B5"
            style={[s.input, shown && badName && s.inputBad]}
            autoCapitalize="words"
          />
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder={t('Email')}
            placeholderTextColor="#9AA3B5"
            style={[s.input, shown && badEmail && s.inputBad]}
            keyboardType="email-address"
            autoCapitalize="none"
          />
          <TextInput
            value={phone}
            onChangeText={setPhone}
            placeholder={t('Phone, with country code')}
            placeholderTextColor="#9AA3B5"
            style={s.input}
            keyboardType="phone-pad"
          />
        </View>

        <Text style={s.section}>{t('Payment')}</Text>
        <View style={[s.card, shadow.card, s.payRow]}>
          <View style={s.payIcon}>
            <Icon name="walletFill" size={22} color={BLUE} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.optName}>{t('AppO account')}</Text>
            <Text style={s.optNote}>{t('Charged in USD when you book')}</Text>
          </View>
          <Icon name="check" size={18} color={BLUE} strokeWidth={2.6} />
        </View>

        {shown && invalid ? <Text style={s.formErr}>{t('Please enter the traveler’s full name and a valid email.')}</Text> : null}
        <View style={{ marginTop: spacing.xl }}>
          <PrimaryButton title={t('Pay {amount} & book', { amount: travel.money(total, cur) })} onPress={ask} loading={busy} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

/* ================================================================== 4 · Confirmation */

export function FlightDoneScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const t = useT();
  const p = route.params as { flight: Flight; date: string; travelers: number; ref: string; amount: number; currency: string; status?: string; xp?: number };
  const shotRef = useRef<any>(null);
  const done = useCallback(() => navigation.popTo('Travel', { tab: 'flights' }), [navigation]);
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        done();
        return true;
      });
      return () => sub.remove();
    }, [done]),
  );
  const f = p.flight;
  const rows: [string, string][] = [
    [t('Booking reference'), p.ref],
    [t('Flight'), [f.airline, f.flight_num].filter(Boolean).join(' ') || '—'],
    [t('Route'), `${f.from || '—'} → ${f.to || '—'}`],
    [t('Date'), travel.prettyDate(p.date)],
    [t('Departs · arrives'), `${f.dep || '—'} · ${f.arr || '—'}`],
    [t('Travelers'), String(p.travelers)],
    [t('Paid with'), t('AppO account')],
  ];
  if (p.status) rows.splice(1, 0, [t('Status'), p.status.charAt(0).toUpperCase() + p.status.slice(1)]);
  if (p.xp) rows.push([t('XP earned'), `+${p.xp}`]);

  return (
    <SafeAreaView style={s.safe} edges={['top', 'bottom']}>
      <View style={s.bar}>
        <View style={{ width: 42 }} />
        <Text style={s.barTitle}>{t('Flight booked')}</Text>
        <View style={{ width: 42 }} />
      </View>
      <ScrollView contentContainerStyle={s.pad} showsVerticalScrollIndicator={false}>
        <View ref={shotRef} collapsable={false} style={{ backgroundColor: BG, paddingBottom: spacing.xs }}>
          <View style={s.doneHead}>
            <View style={s.check}>
              <Icon name="check" size={30} color="#FFFFFF" strokeWidth={3} />
            </View>
            <Text style={s.doneTitle}>{t('Your flight is booked')}</Text>
          </View>
          <View style={[s.card, shadow.card, { paddingVertical: spacing.base }]}>
            {rows.map(([k, v]) => (
              <View key={k} style={s.billRow}>
                <Text style={s.billKey}>{k}</Text>
                <Text style={s.billVal}>{v}</Text>
              </View>
            ))}
            <View style={[s.billRow, s.billTotal]}>
              <Text style={s.billTotalKey}>{t('Total')}</Text>
              <Text style={s.billTotalVal}>{travel.money(p.amount, p.currency)}</Text>
            </View>
          </View>
        </View>
        <View style={{ marginTop: spacing.xl, gap: spacing.m }}>
          <PrimaryButton
            title={t('Share booking')}
            variant="ghost"
            onPress={() => shareReceiptImage(shotRef, `AppO Travel · ${f.airline || ''} ${f.flight_num || ''} · ${f.from} → ${f.to} · ${p.ref}`, 'AppO Travel')}
          />
          <PrimaryButton title={t('Done')} onPress={done} />
        </View>
        <Text style={[s.note, { color: GREY }]}>{t('Find it later under My bookings → Flights.')}</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

// screens/app/HotelScreens.tsx — AppO Travel · Hotels on the live booking API (services/travel.ts).
//
//   HotelSearch (Travel {tab:'hotels'})  destination · check-in + nights · rooms & guests
//   HotelResults {q}                     hotel-codes + search (100 per call) + hotel-details photos, cheapest first
//   HotelRooms {q, code}                 photos, about, facilities, the rooms this search found
//   HotelReview {q, code, bookingCode}   PREBOOK price + cancellation policy + guests + contact → book (AppO account)
//   HotelBooking {conf, fresh?}          booking-detail: status, voucher, guests, policy · Share · Cancel
//   HotelBookings                        the bookings this phone made (booking-detail per row)
//
// Moon's handover pages 1–6, styled in the app's own tokens (golden rule — the doc's "#F9FAFB / Segoe UI" is for the
// web portal). Money is real once the module is live: `book` charges the customer's AppO USD account, so the pay
// button names the amount and asks once more before it is sent, and a booking is only called confirmed when the
// server returns a confirmation number.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  FlatList,
  Image,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StackActions, useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import Icon from '../../components/Icon';
import BackButton from '../../components/BackButton';
import PrimaryButton from '../../components/PrimaryButton';
import { showAlert, showToast } from '../../components/AppModal';
import { shadow } from '../../components/ui';
import { colors, radii, spacing } from '../../theme';
import { useAppSelector } from '../../store';
import { countryByDial } from '../../data/countries';
import { travelTab } from '../../data/travel';
import { useT } from '../../i18n';
import { shareReceiptImage } from '../../utils/shareReceipt';
import * as travel from '../../services/travel';
import type { BookingDetail, Guest, HotelDetail, HotelInfo, HotelQuery, HotelResult, HotelRoom, RoomGuests, TravelCity, TravelCountry } from '../../services/travel';

const NAVY = '#0A1E5A';
const BLUE = '#1E6BFF';
const BG = '#F6F7FB';
const GREY = '#6B7690';
const MAX_ROOMS = 4;
const MAX_ADULTS = 6;
const MAX_CHILDREN = 4;

const DAY = 86_400_000;
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayLabel = (d: Date) => `${WD[d.getDay()]} ${d.getDate()} ${MON[d.getMonth()]}`;
const guestsCount = (rooms: RoomGuests[]) => rooms.reduce((n, r) => n + r.adults + r.childrenAges.length, 0);

/* ================================================================== shared bits */

function Bar({ title, right }: { title: string; right?: React.ReactNode }) {
  return (
    <View style={s.bar}>
      <BackButton />
      <Text style={s.barTitle} numberOfLines={1}>{title}</Text>
      {right || <View style={{ width: 42 }} />}
    </View>
  );
}

function Stars({ n, size = 12 }: { n: number; size?: number }) {
  if (!n) return null;
  return (
    <View style={{ flexDirection: 'row', gap: 1 }}>
      {Array.from({ length: n }).map((_, i) => (
        <Icon key={i} name="star" size={size} color="#F5A623" />
      ))}
    </View>
  );
}

function Stepper({ value, min, max, onChange }: { value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <View style={s.stepper}>
      <TouchableOpacity style={[s.stepBtn, value <= min && s.stepOff]} disabled={value <= min} onPress={() => onChange(value - 1)} hitSlop={8}>
        <Icon name="minus" size={16} color={value <= min ? '#B8C0D0' : BLUE} strokeWidth={2.4} />
      </TouchableOpacity>
      <Text style={s.stepVal}>{value}</Text>
      <TouchableOpacity style={[s.stepBtn, value >= max && s.stepOff]} disabled={value >= max} onPress={() => onChange(value + 1)} hitSlop={8}>
        <Icon name="plus" size={16} color={value >= max ? '#B8C0D0' : BLUE} strokeWidth={2.4} />
      </TouchableOpacity>
    </View>
  );
}

function Problem({ text, onRetry }: { text: string; onRetry?: () => void }) {
  const t = useT();
  return (
    <View style={[s.card, shadow.card, s.problem]}>
      <Icon name="hotel" size={28} color="#9AA6BF" />
      <Text style={s.problemText}>{text}</Text>
      {onRetry ? (
        <TouchableOpacity style={s.retry} onPress={onRetry}>
          <Text style={s.retryText}>{t('Try again')}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

function Loading({ text }: { text: string }) {
  return (
    <View style={s.loading}>
      <ActivityIndicator color={BLUE} size="large" />
      <Text style={s.loadingText}>{text}</Text>
    </View>
  );
}

const errText = (e: any) => String(e?.message || 'Something went wrong. Please try again.');

/* ================================================================== 1 · Search */

type PickStage = 'country' | 'city';

export function HotelSearchScreen() {
  const navigation = useNavigation<any>();
  const t = useT();
  const profile = useAppSelector(st => st.auth.profile);
  const def = travelTab('hotels');
  const home = countryByDial(profile?.phn_no_cc) || null;

  const [country, setCountry] = useState<TravelCountry | null>(home ? { Code: home.code, Name: home.name } : { Code: 'PA', Name: 'Panama' });
  const [city, setCity] = useState<TravelCity | null>(null);
  const tomorrow = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return new Date(d.getTime() + DAY);
  }, []);
  const days = useMemo(() => Array.from({ length: 120 }, (_, i) => new Date(tomorrow.getTime() + i * DAY)), [tomorrow]);
  const [checkIn, setCheckIn] = useState(days[0]);
  const [nights, setNights] = useState(2);
  const [rooms, setRooms] = useState<RoomGuests[]>([{ adults: 2, childrenAges: [] }]);
  const [pick, setPick] = useState<PickStage | null>(null);

  const checkOut = new Date(checkIn.getTime() + nights * DAY);
  const setRoom = (i: number, r: RoomGuests) => setRooms(rs => rs.map((x, k) => (k === i ? r : x)));

  function go() {
    if (!country || !city) {
      setPick(country ? 'city' : 'country');
      return;
    }
    const q: HotelQuery = {
      countryCode: country.Code,
      countryName: country.Name,
      cityCode: city.Code,
      cityName: city.Name,
      checkIn: travel.ymd(checkIn),
      checkOut: travel.ymd(checkOut),
      nationality: home?.code || country.Code,
      rooms,
    };
    navigation.navigate('HotelResults', { q });
  }

  return (
    <SafeAreaView style={s.safe} edges={['top', 'bottom']}>
      <Bar
        title={t(def.label)}
        right={
          <TouchableOpacity style={s.barBtn} onPress={() => navigation.navigate('HotelBookings')} accessibilityLabel={t('My bookings')}>
            <Icon name="calendar" size={20} color={NAVY} />
          </TouchableOpacity>
        }
      />
      <ScrollView contentContainerStyle={s.pad} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <View style={s.hero}>
          <Image source={def.photo} style={s.heroImg} resizeMode="cover" resizeMethod="resize" fadeDuration={0} />
          <View style={s.heroShade} />
          <View style={s.heroText}>
            <Text style={s.heroTitle}>{t('Find your stay')}</Text>
            <Text style={s.heroSub}>{t('Live prices and rooms, paid from your AppO account.')}</Text>
          </View>
        </View>

        {/* destination */}
        <Text style={s.section}>{t('Destination')}</Text>
        <View style={[s.card, shadow.card]}>
          <TouchableOpacity style={s.fieldRow} onPress={() => setPick('country')} activeOpacity={0.8}>
            <Icon name="globe" size={20} color={BLUE} />
            <View style={{ flex: 1 }}>
              <Text style={s.fieldLabel}>{t('Country')}</Text>
              <Text style={s.fieldVal}>{country?.Name || t('Choose a country')}</Text>
            </View>
            <Icon name="chevron" size={16} color={colors.textTertiary} strokeWidth={2.2} />
          </TouchableOpacity>
          <TouchableOpacity style={[s.fieldRow, s.line]} onPress={() => setPick('city')} activeOpacity={0.8} disabled={!country}>
            <Icon name="location" size={20} color={BLUE} />
            <View style={{ flex: 1 }}>
              <Text style={s.fieldLabel}>{t('City')}</Text>
              <Text style={[s.fieldVal, !city && s.fieldHint]}>{city?.Name || t('Choose a city')}</Text>
            </View>
            <Icon name="chevron" size={16} color={colors.textTertiary} strokeWidth={2.2} />
          </TouchableOpacity>
        </View>

        {/* dates */}
        <Text style={s.section}>{t('Check-in')}</Text>
        <FlatList
          horizontal
          data={days}
          keyExtractor={d => String(d.getTime())}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: spacing.s, paddingVertical: 2 }}
          initialNumToRender={8}
          renderItem={({ item }) => {
            const on = item.getTime() === checkIn.getTime();
            return (
              <TouchableOpacity style={[s.dayChip, on && s.dayChipOn]} onPress={() => setCheckIn(item)} activeOpacity={0.8}>
                <Text style={[s.dayWd, on && s.dayOn]}>{WD[item.getDay()]}</Text>
                <Text style={[s.dayNum, on && s.dayOn]}>{item.getDate()}</Text>
                <Text style={[s.dayWd, on && s.dayOn]}>{MON[item.getMonth()]}</Text>
              </TouchableOpacity>
            );
          }}
        />
        <View style={[s.card, shadow.card, s.rowBetween, { marginTop: spacing.m, paddingVertical: spacing.m }]}>
          <View>
            <Text style={s.fieldLabel}>{t('Nights')}</Text>
            <Text style={s.fieldVal}>
              {dayLabel(checkIn)} → {dayLabel(checkOut)}
            </Text>
          </View>
          <Stepper value={nights} min={1} max={30} onChange={setNights} />
        </View>

        {/* rooms & guests */}
        <Text style={s.section}>{t('Rooms & guests')}</Text>
        {rooms.map((r, i) => (
          <View key={i} style={[s.card, shadow.card, { marginBottom: spacing.ms, paddingVertical: spacing.s }]}>
            <View style={[s.rowBetween, { paddingVertical: spacing.s }]}>
              <Text style={s.optName}>{t('Room {n}', { n: i + 1 })}</Text>
              {rooms.length > 1 ? (
                <TouchableOpacity onPress={() => setRooms(rs => rs.filter((_, k) => k !== i))} hitSlop={8}>
                  <Text style={s.linkRed}>{t('Remove')}</Text>
                </TouchableOpacity>
              ) : null}
            </View>
            <View style={[s.rowBetween, s.guestRow]}>
              <Text style={s.guestLabel}>{t('Adults')}</Text>
              <Stepper value={r.adults} min={1} max={MAX_ADULTS} onChange={v => setRoom(i, { ...r, adults: v })} />
            </View>
            <View style={[s.rowBetween, s.guestRow]}>
              <Text style={s.guestLabel}>{t('Children')}</Text>
              <Stepper
                value={r.childrenAges.length}
                min={0}
                max={MAX_CHILDREN}
                onChange={v => setRoom(i, { ...r, childrenAges: v > r.childrenAges.length ? [...r.childrenAges, 8] : r.childrenAges.slice(0, v) })}
              />
            </View>
            {r.childrenAges.map((age, c) => (
              <View key={c} style={[s.rowBetween, s.guestRow]}>
                <Text style={s.guestSub}>{t('Child {n} age', { n: c + 1 })}</Text>
                <Stepper
                  value={age}
                  min={0}
                  max={17}
                  onChange={v => setRoom(i, { ...r, childrenAges: r.childrenAges.map((a, k) => (k === c ? v : a)) })}
                />
              </View>
            ))}
          </View>
        ))}
        {rooms.length < MAX_ROOMS ? (
          <TouchableOpacity style={s.addRoom} onPress={() => setRooms(rs => [...rs, { adults: 1, childrenAges: [] }])} activeOpacity={0.8}>
            <Icon name="plus" size={16} color={BLUE} strokeWidth={2.4} />
            <Text style={s.addRoomText}>{t('Add a room')}</Text>
          </TouchableOpacity>
        ) : null}

        <View style={{ marginTop: spacing.xl }}>
          <PrimaryButton title={city ? t('Search hotels') : t('Choose a city')} onPress={go} />
        </View>
        <Text style={s.note}>
          {t('{rooms} room(s) · {guests} guest(s) · {nights} night(s)', { rooms: rooms.length, guests: guestsCount(rooms), nights })}
        </Text>
      </ScrollView>

      <PlacePicker
        stage={pick}
        country={country}
        onClose={() => setPick(null)}
        onCountry={c => {
          setCountry(c);
          setCity(null);
          setPick('city');
        }}
        onCity={c => {
          setCity(c);
          setPick(null);
        }}
      />
    </SafeAreaView>
  );
}

/** Country, then city — both from the live lists, both searchable. */
function PlacePicker({
  stage,
  country,
  onClose,
  onCountry,
  onCity,
}: {
  stage: PickStage | null;
  country: TravelCountry | null;
  onClose: () => void;
  onCountry: (c: TravelCountry) => void;
  onCity: (c: TravelCity) => void;
}) {
  const t = useT();
  const [list, setList] = useState<{ Code: string; Name: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<any>(null);
  const [text, setText] = useState('');

  const load = useCallback(async () => {
    if (!stage) return;
    setBusy(true);
    setErr(null);
    setList([]);
    try {
      setList(stage === 'country' ? await travel.countries() : await travel.cities(country?.Code || 'PA'));
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  }, [stage, country?.Code]);

  useEffect(() => {
    setText('');
    load();
  }, [load]);

  const q = text.trim().toLowerCase();
  const shown = q ? list.filter(x => x.Name.toLowerCase().includes(q)) : list;

  return (
    <Modal visible={!!stage} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={s.safe} edges={['top', 'bottom']}>
        <View style={s.bar}>
          <TouchableOpacity style={s.barBtn} onPress={onClose} accessibilityLabel={t('Close')}>
            <Icon name="close" size={20} color={NAVY} />
          </TouchableOpacity>
          <Text style={s.barTitle}>{stage === 'country' ? t('Choose a country') : t('Choose a city')}</Text>
          <View style={{ width: 42 }} />
        </View>
        <View style={s.searchBox}>
          <Icon name="search" size={18} color={GREY} />
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder={stage === 'country' ? t('Search country') : t('Search city in {c}', { c: country?.Name || '' })}
            placeholderTextColor="#9AA3B5"
            style={s.searchInput}
            autoCorrect={false}
          />
        </View>
        {busy ? (
          <Loading text={t('Loading…')} />
        ) : err ? (
          <View style={s.pad}>
            <Problem
              text={errText(err)}
              onRetry={load}
            />
          </View>
        ) : (
          <FlatList
            data={shown}
            keyExtractor={x => x.Code}
            keyboardShouldPersistTaps="handled"
            initialNumToRender={20}
            contentContainerStyle={{ paddingHorizontal: spacing.base, paddingBottom: spacing.giant }}
            ListEmptyComponent={<Text style={s.note}>{t('Nothing found.')}</Text>}
            renderItem={({ item }) => (
              <TouchableOpacity
                style={s.pickRow}
                onPress={() => (stage === 'country' ? onCountry(item) : onCity(item))}
                activeOpacity={0.7}>
                <Text style={s.pickText}>{item.Name}</Text>
                {stage === 'country' ? <Text style={s.pickCode}>{item.Code}</Text> : null}
              </TouchableOpacity>
            )}
          />
        )}
      </SafeAreaView>
    </Modal>
  );
}

/* ================================================================== 2 · Results */

interface Card {
  code: string;
  result: HotelResult;
  info?: HotelInfo;
  from: number;
  stars: number;
}

export function HotelResultsScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const t = useT();
  const q: HotelQuery = route.params.q;
  const [cards, setCards] = useState<Card[] | null>(null);
  const [photos, setPhotos] = useState<Record<string, string>>({});
  const [err, setErr] = useState<any>(null);
  const [stage, setStage] = useState('');
  const [sort, setSort] = useState<'price' | 'stars'>('price');

  const run = useCallback(async () => {
    setCards(null);
    setErr(null);
    try {
      setStage(t('Finding hotels in {city}…', { city: q.cityName }));
      const hotels = await travel.hotelsInCity(q.cityCode);
      if (!hotels.length) {
        setCards([]);
        return;
      }
      setStage(t('Checking live prices in {n} hotels…', { n: Math.min(hotels.length, 400) }));
      const found = await travel.search(q, hotels.map(h => String(h.HotelCode)));
      const byCode = new Map(hotels.map(h => [String(h.HotelCode), h]));
      const list: Card[] = found
        .filter(r => r.Rooms?.length)
        .map(r => {
          const info = byCode.get(String(r.HotelCode));
          return { code: String(r.HotelCode), result: r, info, from: travel.minFare(r), stars: travel.stars(info?.HotelRating) };
        });
      setCards(list);
      // photos after the list is up — the list never waits on them
      travel
        .hotelDetails(list.map(c => c.code))
        .then(m => {
          const next: Record<string, string> = {};
          m.forEach((d, code) => {
            const img = d.Image || d.Images?.[0];
            if (img) next[code] = img;
          });
          setPhotos(next);
        })
        .catch(() => {});
    } catch (e: any) {
      if (e?.code === 201) setCards([]);
      else setErr(e);
    }
  }, [q, t]);

  useEffect(() => {
    run();
  }, [run]);

  const sorted = useMemo(
    () => (cards ? [...cards].sort((a, b) => (sort === 'price' ? a.from - b.from : b.stars - a.stars || a.from - b.from)) : []),
    [cards, sort],
  );
  const nights = travel.nightsBetween(q.checkIn, q.checkOut);

  return (
    <SafeAreaView style={s.safe} edges={['top', 'bottom']}>
      <Bar title={q.cityName} />
      <View style={s.queryLine}>
        <Text style={s.queryText} numberOfLines={1}>
          {travel.prettyDate(q.checkIn)} → {travel.prettyDate(q.checkOut)} · {t('{n} night(s)', { n: nights })} · {t('{n} guest(s)', { n: guestsCount(q.rooms) })}
        </Text>
      </View>

      {err ? (
        <View style={s.pad}>
          <Problem text={errText(err)} onRetry={run} />
        </View>
      ) : !cards ? (
        <Loading text={stage} />
      ) : !cards.length ? (
        <View style={s.pad}>
          <Problem text={t('No rooms are available for these dates and guests. Try other dates or fewer guests.')} />
        </View>
      ) : (
        <FlatList
          data={sorted}
          keyExtractor={c => c.code}
          contentContainerStyle={{ paddingHorizontal: spacing.base, paddingBottom: spacing.giant }}
          initialNumToRender={6}
          maxToRenderPerBatch={8}
          windowSize={7}
          removeClippedSubviews
          ListHeaderComponent={
            <View style={[s.rowBetween, { marginVertical: spacing.s }]}>
              <Text style={s.count}>{t('{n} hotels available', { n: cards.length })}</Text>
              <View style={{ flexDirection: 'row', gap: spacing.s }}>
                {(['price', 'stars'] as const).map(k => (
                  <TouchableOpacity key={k} style={[s.sortChip, sort === k && s.sortOn]} onPress={() => setSort(k)}>
                    <Text style={[s.sortText, sort === k && { color: '#fff' }]}>{k === 'price' ? t('Lowest price') : t('Top rated')}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          }
          renderItem={({ item }) => (
            <HotelCard
              card={item}
              photo={photos[item.code]}
              nights={nights}
              onPress={() => navigation.navigate('HotelRooms', { q, code: item.code })}
            />
          )}
        />
      )}
    </SafeAreaView>
  );
}

const HotelCard = React.memo(function HotelCard({ card, photo, nights, onPress }: { card: Card; photo?: string; nights: number; onPress: () => void }) {
  const t = useT();
  const cur = card.result.Currency || 'USD';
  return (
    <TouchableOpacity style={[s.hotelCard, shadow.card]} onPress={onPress} activeOpacity={0.85}>
      {photo ? (
        <Image source={{ uri: photo }} style={s.hotelPhoto} resizeMode="cover" resizeMethod="resize" fadeDuration={0} />
      ) : (
        <View style={[s.hotelPhoto, s.photoEmpty]}>
          <Icon name="hotel" size={26} color="#AEB8CC" />
        </View>
      )}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.hotelName} numberOfLines={2}>{card.info?.HotelName || t('Hotel {code}', { code: card.code })}</Text>
        <Stars n={card.stars} />
        {card.info?.Address ? <Text style={s.hotelAddr} numberOfLines={1}>{card.info.Address.trim()}</Text> : null}
        <View style={s.hotelFoot}>
          <View>
            <Text style={s.fromLabel}>{t('from')}</Text>
            <Text style={s.fromPrice}>{travel.money(card.from, cur)}</Text>
          </View>
          <Text style={s.perStay}>
            {t('{n} night(s)', { n: nights })} · {t('{n} room option(s)', { n: card.result.Rooms.length })}
          </Text>
        </View>
      </View>
    </TouchableOpacity>
  );
});

/* ================================================================== 3 · Hotel + rooms */

export function HotelRoomsScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const t = useT();
  const { width } = useWindowDimensions();
  const q: HotelQuery = route.params.q;
  const code: string = route.params.code;
  const result = travel.searchResult(code);
  const [detail, setDetail] = useState<HotelDetail | undefined>(travel.cachedDetail(code));
  const [more, setMore] = useState(false);

  useEffect(() => {
    if (detail) return;
    travel
      .hotelDetails([code])
      .then(m => setDetail(m.get(code)))
      .catch(() => {});
  }, [code, detail]);

  if (!result) {
    return (
      <SafeAreaView style={s.safe} edges={['top', 'bottom']}>
        <Bar title={t('Hotel')} />
        <View style={s.pad}>
          <Problem text={t('These prices have expired. Please search again.')} onRetry={() => navigation.goBack()} />
        </View>
      </SafeAreaView>
    );
  }

  const images = (detail?.Images?.length ? detail.Images : detail?.Image ? [detail.Image] : []).slice(0, 12);
  const about = travel.plain(detail?.Description);
  const facilities = (detail?.HotelFacilities || []).slice(0, 12);
  const rooms = [...result.Rooms].sort((a, b) => a.TotalFare - b.TotalFare);
  const name = detail?.HotelName || t('Hotel {code}', { code });

  return (
    <View style={s.safe}>
      <ScrollView contentContainerStyle={{ paddingBottom: spacing.giant }} showsVerticalScrollIndicator={false}>
        <View>
          {images.length ? (
            <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false}>
              {images.map(u => (
                <Image key={u} source={{ uri: u }} style={{ width, height: 250 }} resizeMode="cover" resizeMethod="resize" fadeDuration={0} />
              ))}
            </ScrollView>
          ) : (
            <View style={[{ width, height: 220 }, s.photoEmpty]}>
              <Icon name="hotel" size={40} color="#AEB8CC" />
            </View>
          )}
          <SafeAreaView edges={['top']} style={s.photoBar}>
            <BackButton onPhoto />
            {images.length > 1 ? (
              <View style={s.photoCount}>
                <Text style={s.photoCountText}>{t('{n} photos', { n: images.length })}</Text>
              </View>
            ) : (
              <View style={{ width: 42 }} />
            )}
          </SafeAreaView>
        </View>

        <View style={s.sheetBody}>
          <Text style={s.h1}>{name}</Text>
          <View style={{ marginTop: 4 }}>
            <Stars n={travel.stars(detail?.HotelRating)} size={14} />
          </View>
          {detail?.Address ? (
            <View style={s.placeRow}>
              <Icon name="location" size={16} color={BLUE} />
              <Text style={s.placeSub}>{[detail.Address.trim(), detail.CityName].filter(Boolean).join(', ')}</Text>
            </View>
          ) : null}
          <View style={s.timesRow}>
            <View style={s.timeBox}>
              <Text style={s.fieldLabel}>{t('Check-in')}</Text>
              <Text style={s.timeVal}>{travel.prettyDate(q.checkIn)}</Text>
              {detail?.CheckInTime ? <Text style={s.timeSub}>{t('from {time}', { time: detail.CheckInTime })}</Text> : null}
            </View>
            <View style={s.timeBox}>
              <Text style={s.fieldLabel}>{t('Check-out')}</Text>
              <Text style={s.timeVal}>{travel.prettyDate(q.checkOut)}</Text>
              {detail?.CheckOutTime ? <Text style={s.timeSub}>{t('until {time}', { time: detail.CheckOutTime })}</Text> : null}
            </View>
          </View>

          {about ? (
            <>
              <Text style={s.section}>{t('About')}</Text>
              <Text style={s.about} numberOfLines={more ? undefined : 4}>{about}</Text>
              <TouchableOpacity onPress={() => setMore(m => !m)}>
                <Text style={s.link}>{more ? t('Show less') : t('Read more')}</Text>
              </TouchableOpacity>
            </>
          ) : null}

          {facilities.length ? (
            <>
              <Text style={s.section}>{t('Facilities')}</Text>
              <View style={s.chips}>
                {facilities.map(f => (
                  <View key={f} style={s.facChip}>
                    <Text style={s.facText}>{f}</Text>
                  </View>
                ))}
              </View>
            </>
          ) : null}

          <Text style={s.section}>{t('Choose your room')}</Text>
          {rooms.map(r => (
            <RoomCard
              key={r.BookingCode}
              room={r}
              currency={result.Currency}
              onSelect={() => navigation.navigate('HotelReview', { q, code, bookingCode: r.BookingCode, name })}
            />
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

function RoomCard({ room, currency, onSelect }: { room: HotelRoom; currency: string; onSelect: () => void }) {
  const t = useT();
  const promo = Array.isArray(room.RoomPromotion) ? room.RoomPromotion[0] : room.RoomPromotion;
  return (
    <View style={[s.card, shadow.card, s.roomCard]}>
      <Text style={s.optName}>{travel.roomName(room)}</Text>
      <View style={s.tags}>
        {room.MealType ? <Text style={s.tag}>{room.MealType.replace(/_/g, ' ')}</Text> : null}
        <Text style={[s.tag, room.IsRefundable ? s.tagGreen : s.tagAmber]}>{room.IsRefundable ? t('Refundable') : t('Non-refundable')}</Text>
        {promo ? <Text style={[s.tag, s.tagBlue]}>{promo}</Text> : null}
      </View>
      {room.Inclusion ? <Text style={s.optNote}>{room.Inclusion.split(',').join(' · ')}</Text> : null}
      <View style={[s.rowBetween, { marginTop: spacing.m }]}>
        <View>
          <Text style={s.fromPrice}>{travel.money(room.TotalFare, currency)}</Text>
          <Text style={s.taxNote}>{t('incl. {tax} taxes', { tax: travel.money(room.TotalTax, currency) })}</Text>
        </View>
        <TouchableOpacity style={s.selectBtn} onPress={onSelect} activeOpacity={0.85}>
          <Text style={s.selectText}>{t('Select')}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

/* ================================================================== 4 · Review + pay (prebook → book) */

export function HotelReviewScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const t = useT();
  const { q, code, bookingCode, name } = route.params as { q: HotelQuery; code: string; bookingCode: string; name: string };
  const user = useAppSelector(st => st.session.user);
  const profile = useAppSelector(st => st.auth.profile);
  const searched = travel.searchResult(code)?.Rooms.find(r => r.BookingCode === bookingCode);

  const [pre, setPre] = useState<HotelResult | null>(null);
  const [err, setErr] = useState<any>(null);
  const [showRules, setShowRules] = useState(false);
  const fullName = (user?.full_name || profile?.cust_name || '').trim().split(/\s+/);
  const [guests, setGuests] = useState<Guest[]>(() =>
    q.rooms.map((_, i) => ({ title: 'Mr', firstName: i === 0 ? fullName[0] || '' : '', lastName: i === 0 ? fullName.slice(1).join(' ') : '' })),
  );
  const [email, setEmail] = useState(user?.email || profile?.primary_mail_addr || '');
  const [phone, setPhone] = useState(
    user?.phone || (profile?.primary_mobile_num ? `${profile.phn_no_cc || ''}${profile.primary_mobile_num}` : ''),
  );
  const [busy, setBusy] = useState(false);
  const [shownErrors, setShownErrors] = useState(false);

  const load = useCallback(async () => {
    setErr(null);
    setPre(null);
    try {
      setPre(await travel.prebook(bookingCode));
    } catch (e) {
      setErr(e);
    }
  }, [bookingCode]);

  useEffect(() => {
    load();
  }, [load]);

  const room = pre?.Rooms[0];
  const cur = pre?.Currency || 'USD';
  const nights = travel.nightsBetween(q.checkIn, q.checkOut);
  const policy = travel.policyLines(room?.CancelPolicies, cur);
  const rules = (pre?.RateConditions || []).map(travel.plain).filter(Boolean);
  const changed = searched && room && Math.abs(searched.TotalFare - room.TotalFare) > 0.009;

  const invalid =
    guests.some(g => g.firstName.trim().length < 2 || g.lastName.trim().length < 2) ||
    !/^\S+@\S+\.\S+$/.test(email.trim()) ||
    phone.replace(/\D/g, '').length < 7;

  function askToPay() {
    setShownErrors(true);
    if (!room || invalid) return;
    showAlert(
      t('Confirm booking'),
      t('{amount} will be charged to your AppO account for {hotel}, {from} → {to}.', {
        amount: travel.money(room.TotalFare, cur),
        hotel: name,
        from: travel.prettyDate(q.checkIn),
        to: travel.prettyDate(q.checkOut),
      }),
      [
        { text: t('Cancel'), style: 'cancel' },
        { text: t('Pay & book'), onPress: pay },
      ],
    );
  }

  async function pay() {
    if (!room) return;
    setBusy(true);
    try {
      const r = await travel.book({
        bookingCode,
        totalFare: room.TotalFare, // exactly prebook's — rule 2
        guests,
        email,
        phone,
        userRef: user?.id || profile?.cust_id || 'C',
      });
      await travel.rememberBooking({
        confirmationNumber: r.confirmationNumber,
        hotelName: name,
        hotelCode: code,
        city: q.cityName,
        checkIn: q.checkIn,
        checkOut: q.checkOut,
        total: room.TotalFare,
        currency: cur,
        image: travel.cachedDetail(code)?.Image,
        at: Date.now(),
      });
      navigation.dispatch(StackActions.replace('HotelBooking', { conf: r.confirmationNumber, fresh: true, charged: r.wallet?.charged }));
    } catch (e: any) {
      showAlert(t('Booking not completed'), errText(e));
    } finally {
      setBusy(false);
    }
  }

  const setGuest = (i: number, g: Partial<Guest>) => setGuests(gs => gs.map((x, k) => (k === i ? { ...x, ...g } : x)));

  return (
    <SafeAreaView style={s.safe} edges={['top', 'bottom']}>
      <Bar title={t('Review & pay')} />
      {err ? (
        <View style={s.pad}>
          <Problem text={errText(err)} onRetry={load} />
        </View>
      ) : !room ? (
        <Loading text={t('Confirming the latest price…')} />
      ) : (
        <ScrollView contentContainerStyle={s.pad} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          <View style={[s.card, shadow.card, { paddingVertical: spacing.base }]}>
            <Text style={s.optName}>{name}</Text>
            <Text style={s.optNote}>{travel.roomName(room)}</Text>
            <Text style={s.optNote}>
              {travel.prettyDate(q.checkIn)} → {travel.prettyDate(q.checkOut)} · {t('{n} night(s)', { n: nights })} · {t('{n} room(s)', { n: q.rooms.length })}
            </Text>
          </View>

          {changed ? (
            <View style={s.notice}>
              <Icon name="clock" size={16} color="#B07600" />
              <Text style={s.noticeText}>
                {t('The hotel updated the price from {old} to {now}.', { old: travel.money(searched!.TotalFare, cur), now: travel.money(room.TotalFare, cur) })}
              </Text>
            </View>
          ) : null}

          <Text style={s.section}>{t('Price')}</Text>
          <View style={[s.card, shadow.card, { paddingVertical: spacing.m }]}>
            <View style={s.billRow}>
              <Text style={s.billKey}>{t('Room, {n} night(s)', { n: nights })}</Text>
              <Text style={s.billVal}>{travel.money((room.TotalFare || 0) - (room.TotalTax || 0), cur)}</Text>
            </View>
            <View style={s.billRow}>
              <Text style={s.billKey}>{t('Taxes & fees')}</Text>
              <Text style={s.billVal}>{travel.money(room.TotalTax, cur)}</Text>
            </View>
            <View style={[s.billRow, s.billTotal]}>
              <Text style={s.billTotalKey}>{t('Total')}</Text>
              <Text style={s.billTotalVal}>{travel.money(room.TotalFare, cur)}</Text>
            </View>
          </View>

          <Text style={s.section}>{t('Cancellation policy')}</Text>
          <View style={[s.card, shadow.card, { paddingVertical: spacing.m }]}>
            <Text style={[s.tag, room.IsRefundable ? s.tagGreen : s.tagAmber, { alignSelf: 'flex-start' }]}>
              {room.IsRefundable ? t('Refundable') : t('Non-refundable')}
            </Text>
            {policy.length ? (
              policy.map(p => (
                <Text key={p} style={s.policyLine}>
                  • {p}
                </Text>
              ))
            ) : (
              <Text style={s.policyLine}>{t('The hotel did not send a cancellation policy.')}</Text>
            )}
            {rules.length ? (
              <>
                <TouchableOpacity onPress={() => setShowRules(v => !v)}>
                  <Text style={[s.link, { marginTop: spacing.s }]}>{showRules ? t('Hide hotel rules') : t('Hotel rules')}</Text>
                </TouchableOpacity>
                {showRules ? rules.map((r, i) => <Text key={i} style={s.rule}>{r}</Text>) : null}
              </>
            ) : null}
          </View>

          <Text style={s.section}>{t('Guests')}</Text>
          {guests.map((g, i) => (
            <View key={i} style={[s.card, shadow.card, { paddingVertical: spacing.m, marginBottom: spacing.ms }]}>
              <Text style={s.fieldLabel}>{i === 0 ? t('Lead guest · Room 1') : t('Guest · Room {n}', { n: i + 1 })}</Text>
              <View style={[s.chips, { marginTop: spacing.s }]}>
                {(['Mr', 'Mrs', 'Ms'] as const).map(ti => (
                  <TouchableOpacity key={ti} style={[s.titleChip, g.title === ti && s.titleOn]} onPress={() => setGuest(i, { title: ti })}>
                    <Text style={[s.titleText, g.title === ti && { color: '#fff' }]}>{ti}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <TextInput
                value={g.firstName}
                onChangeText={v => setGuest(i, { firstName: v })}
                placeholder={t('First name')}
                placeholderTextColor="#9AA3B5"
                style={[s.input, shownErrors && g.firstName.trim().length < 2 && s.inputBad]}
                autoCapitalize="words"
              />
              <TextInput
                value={g.lastName}
                onChangeText={v => setGuest(i, { lastName: v })}
                placeholder={t('Last name')}
                placeholderTextColor="#9AA3B5"
                style={[s.input, shownErrors && g.lastName.trim().length < 2 && s.inputBad]}
                autoCapitalize="words"
              />
            </View>
          ))}

          <Text style={s.section}>{t('Contact')}</Text>
          <View style={[s.card, shadow.card, { paddingVertical: spacing.m }]}>
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder={t('Email')}
              placeholderTextColor="#9AA3B5"
              style={[s.input, shownErrors && !/^\S+@\S+\.\S+$/.test(email.trim()) && s.inputBad]}
              keyboardType="email-address"
              autoCapitalize="none"
            />
            <TextInput
              value={phone}
              onChangeText={setPhone}
              placeholder={t('Phone, with country code')}
              placeholderTextColor="#9AA3B5"
              style={[s.input, shownErrors && phone.replace(/\D/g, '').length < 7 && s.inputBad]}
              keyboardType="phone-pad"
            />
            <Text style={s.taxNote}>{t('The voucher and booking updates go to this email.')}</Text>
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

          {shownErrors && invalid ? <Text style={s.formErr}>{t('Please fill in every guest name, a valid email and a phone number.')}</Text> : null}
          <View style={{ marginTop: spacing.xl }}>
            <PrimaryButton title={t('Pay {amount} & book', { amount: travel.money(room.TotalFare, cur) })} onPress={askToPay} loading={busy} />
          </View>
          <View style={s.secure}>
            <Icon name="lock" size={14} color="#8A93A8" />
            <Text style={s.secureText}>{t('You are only charged when the hotel confirms.')}</Text>
          </View>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

/* ================================================================== 5 · Booking (confirmation / detail / cancel) */

const STATUS_TONE: Record<string, { bg: string; fg: string }> = {
  Confirmed: { bg: '#E7F7EF', fg: '#16955A' },
  Cancelled: { bg: '#FDECEC', fg: '#D23B3B' },
  CancellationInProgress: { bg: '#FFF3D6', fg: '#B07600' },
};
const statusWords = (v?: string) => (v || 'Pending').replace(/([a-z])([A-Z])/g, '$1 $2');

export function HotelBookingScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const t = useT();
  const { conf, fresh, charged } = route.params as { conf: string; fresh?: boolean; charged?: number };
  const [d, setD] = useState<BookingDetail | null>(null);
  const [err, setErr] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const shotRef = useRef<any>(null);

  const load = useCallback(async () => {
    setErr(null);
    try {
      setD(await travel.bookingDetail(conf));
    } catch (e) {
      setErr(e);
    }
  }, [conf]);

  useEffect(() => {
    load();
  }, [load]);

  // a fresh confirmation is the end of the flow: back goes to the hotel search, not into Review again
  const done = useCallback(() => (fresh ? navigation.popTo('Travel', { tab: 'hotels' }) : navigation.goBack()), [fresh, navigation]);
  useFocusEffect(
    useCallback(() => {
      if (!fresh) return undefined;
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        done();
        return true;
      });
      return () => sub.remove();
    }, [fresh, done]),
  );

  const room = d?.Rooms?.[0];
  const cur = room?.Currency || 'USD';
  const total = (d?.Rooms || []).reduce((n, r) => n + (Number(r.TotalFare) || 0), 0);
  const status = d?.BookingStatus;
  const tone = STATUS_TONE[status || ''] || { bg: '#EEF1F6', fg: GREY };
  const names = (d?.Rooms || []).flatMap(r =>
    (r.CustomerDetails || []).flatMap(c => (c.CustomerNames || []).map(n => [n.Title, n.FirstName, n.LastName].filter(Boolean).join(' '))),
  );
  const policy = travel.policyLines(room?.CancelPolicies, cur);
  const canCancel = status === 'Confirmed';

  function askCancel() {
    showAlert(
      t('Cancel this booking?'),
      [t('Cancellation policy:'), ...policy.map(p => `• ${p}`), '', t('Any refund goes back to your AppO account, minus the hotel’s cancellation charge.')].join('\n'),
      [
        { text: t('Keep booking'), style: 'cancel' },
        { text: t('Cancel booking'), style: 'destructive', onPress: doCancel },
      ],
    );
  }

  async function doCancel() {
    setBusy(true);
    try {
      await travel.cancelBooking(conf);
      showToast(t('Cancellation requested'));
      await load();
    } catch (e) {
      showAlert(t('Could not cancel'), errText(e));
    } finally {
      setBusy(false);
    }
  }

  const rows: [string, string][] = d
    ? [
        [t('Confirmation no.'), d.ConfirmationNumber || conf],
        [t('Hotel'), d.HotelDetails?.HotelName || '—'],
        [t('Address'), [d.HotelDetails?.AddressLine1, d.HotelDetails?.City].filter(Boolean).join(' ') || '—'],
        [t('Check-in'), travel.prettyDate(d.CheckIn)],
        [t('Check-out'), travel.prettyDate(d.CheckOut)],
        [t('Rooms'), (d.Rooms || []).map(travel.roomName).join(' · ') || String(d.NoOfRooms || 1)],
        [t('Guests'), names.join(', ') || '—'],
        [t('Booked on'), travel.prettyDate(d.BookingDate)],
        [t('Voucher'), d.VoucherStatus ? t('Issued') : t('Not issued yet')],
        [t('Paid with'), t('AppO account')],
      ]
    : [];

  return (
    <SafeAreaView style={s.safe} edges={['top', 'bottom']}>
      <View style={s.bar}>
        {fresh ? <View style={{ width: 42 }} /> : <BackButton />}
        <Text style={s.barTitle}>{fresh ? t('Booking confirmed') : t('Booking')}</Text>
        <View style={{ width: 42 }} />
      </View>
      {err && !d ? (
        <View style={s.pad}>
          <Problem text={errText(err)} onRetry={load} />
          {fresh ? (
            <Text style={s.note}>{t('Your booking {conf} was made — the details could not be loaded right now.', { conf })}</Text>
          ) : null}
        </View>
      ) : !d ? (
        <Loading text={t('Loading your booking…')} />
      ) : (
        <ScrollView contentContainerStyle={s.pad} showsVerticalScrollIndicator={false} refreshControl={<RefreshControl refreshing={false} onRefresh={load} />}>
          <View ref={shotRef} collapsable={false} style={{ backgroundColor: BG, paddingBottom: spacing.xs }}>
            <View style={s.doneHead}>
              <View style={[s.check, status === 'Cancelled' && { backgroundColor: '#D23B3B', borderColor: '#F8D5D5' }]}>
                <Icon name={status === 'Cancelled' ? 'close' : 'check'} size={30} color="#FFFFFF" strokeWidth={3} />
              </View>
              <Text style={s.doneTitle}>{fresh && status === 'Confirmed' ? t('Your stay is booked') : d.HotelDetails?.HotelName || t('Hotel booking')}</Text>
              <View style={[s.statusPill, { backgroundColor: tone.bg }]}>
                <Text style={[s.statusText, { color: tone.fg }]}>{t(statusWords(status))}</Text>
              </View>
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
                <Text style={s.billTotalVal}>{travel.money(charged ?? total, cur)}</Text>
              </View>
            </View>
          </View>

          {policy.length ? (
            <>
              <Text style={s.section}>{t('Cancellation policy')}</Text>
              <View style={[s.card, shadow.card, { paddingVertical: spacing.m }]}>
                {policy.map(p => (
                  <Text key={p} style={s.policyLine}>
                    • {p}
                  </Text>
                ))}
              </View>
            </>
          ) : null}

          <View style={{ marginTop: spacing.xl, gap: spacing.m }}>
            <PrimaryButton
              title={t('Share booking')}
              variant="ghost"
              onPress={() =>
                shareReceiptImage(shotRef, `AppO Travel · ${d.HotelDetails?.HotelName || ''} · ${travel.prettyDate(d.CheckIn)} → ${travel.prettyDate(d.CheckOut)} · ${conf}`, 'AppO Travel')
              }
            />
            {canCancel ? (
              <TouchableOpacity style={s.cancelBtn} onPress={askCancel} disabled={busy} activeOpacity={0.8}>
                {busy ? <ActivityIndicator color="#D23B3B" /> : <Text style={s.cancelText}>{t('Cancel booking')}</Text>}
              </TouchableOpacity>
            ) : null}
            {fresh ? <PrimaryButton title={t('Done')} onPress={done} /> : null}
          </View>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

/* ================================================================== 6 · My bookings */

export function HotelBookingsScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const t = useT();
  const [tab, setTab] = useState<'hotels' | 'flights'>(route.params?.tab === 'flights' ? 'flights' : 'hotels');
  const [list, setList] = useState<travel.MyBooking[] | null>(null);
  const [status, setStatus] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    const mine = await travel.myBookings();
    setList(mine);
    mine.slice(0, 20).forEach(b =>
      travel
        .bookingDetail(b.confirmationNumber)
        .then(d => d.BookingStatus && setStatus(st => ({ ...st, [b.confirmationNumber]: d.BookingStatus! })))
        .catch(() => {}),
    );
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  return (
    <SafeAreaView style={s.safe} edges={['top', 'bottom']}>
      <Bar title={t('My bookings')} />
      <View style={[s.rowBetween, { justifyContent: 'center', marginBottom: spacing.s }]}>
        {(['hotels', 'flights'] as const).map(k => (
          <TouchableOpacity key={k} style={[s.sortChip, tab === k && s.sortOn, { paddingHorizontal: spacing.xl }]} onPress={() => setTab(k)}>
            <Text style={[s.sortText, tab === k && { color: '#fff' }]}>{k === 'hotels' ? t('Hotels') : t('Flights')}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {tab === 'flights' ? (
        <FlightBookingsList />
      ) : !list ? (
        <Loading text={t('Loading…')} />
      ) : (
        <FlatList
          data={list}
          keyExtractor={b => b.confirmationNumber}
          contentContainerStyle={s.pad}
          refreshControl={<RefreshControl refreshing={false} onRefresh={load} />}
          ListEmptyComponent={<Problem text={t('No hotel bookings yet. The stays you book in AppO show up here.')} />}
          renderItem={({ item }) => {
            const st = status[item.confirmationNumber];
            const tone = STATUS_TONE[st || ''] || { bg: '#EEF1F6', fg: GREY };
            return (
              <TouchableOpacity
                style={[s.hotelCard, shadow.card]}
                onPress={() => navigation.navigate('HotelBooking', { conf: item.confirmationNumber })}
                activeOpacity={0.85}>
                {item.image ? (
                  <Image source={{ uri: item.image }} style={s.bookPhoto} resizeMode="cover" resizeMethod="resize" fadeDuration={0} />
                ) : (
                  <View style={[s.bookPhoto, s.photoEmpty]}>
                    <Icon name="hotel" size={22} color="#AEB8CC" />
                  </View>
                )}
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.hotelName} numberOfLines={1}>{item.hotelName}</Text>
                  <Text style={s.hotelAddr} numberOfLines={1}>
                    {item.city} · {travel.prettyDate(item.checkIn)} → {travel.prettyDate(item.checkOut)}
                  </Text>
                  <View style={[s.rowBetween, { marginTop: 6 }]}>
                    <Text style={s.fromPrice}>{travel.money(item.total, item.currency)}</Text>
                    <View style={[s.statusPill, { backgroundColor: tone.bg, marginTop: 0 }]}>
                      <Text style={[s.statusText, { color: tone.fg }]}>{st ? t(statusWords(st)) : item.confirmationNumber}</Text>
                    </View>
                  </View>
                </View>
              </TouchableOpacity>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}

/** Flights tab of My bookings — the customer's own, from `GET /travel/bookings?service_type=flights`. */
function FlightBookingsList() {
  const t = useT();
  const [list, setList] = useState<travel.ServiceBooking[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setErr(null);
    try {
      setList(await travel.serviceBookings('flights'));
    } catch (e) {
      setErr(errText(e));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function askCancel(b: travel.ServiceBooking) {
    const id = travel.bookingId(b);
    showAlert(t('Cancel this booking?'), t('Any refund goes back to your AppO account.'), [
      { text: t('Keep booking'), style: 'cancel' },
      {
        text: t('Cancel booking'),
        style: 'destructive',
        onPress: async () => {
          setBusy(id);
          try {
            const r = await travel.cancelServiceBooking(id);
            showToast(r?.message || t('Cancellation requested'));
            await load();
          } catch (e) {
            showAlert(t('Could not cancel'), errText(e));
          } finally {
            setBusy(null);
          }
        },
      },
    ]);
  }

  if (err) {
    return (
      <View style={s.pad}>
        <Problem text={err} onRetry={load} />
      </View>
    );
  }
  if (!list) return <Loading text={t('Loading…')} />;
  return (
    <FlatList
      data={list}
      keyExtractor={(b, i) => travel.bookingId(b) || String(i)}
      contentContainerStyle={s.pad}
      refreshControl={<RefreshControl refreshing={false} onRefresh={load} />}
      ListEmptyComponent={<Problem text={t('No flight bookings yet. The flights you book in AppO show up here.')} />}
      renderItem={({ item: b }) => {
        const st = String(b.status || '');
        const cancelled = /cancel/i.test(st);
        const tone = cancelled ? STATUS_TONE.Cancelled : /confirm|book|paid|complete/i.test(st) ? STATUS_TONE.Confirmed : { bg: '#EEF1F6', fg: GREY };
        const id = travel.bookingId(b);
        return (
          <View style={[s.card, shadow.card, { paddingVertical: spacing.m, marginBottom: spacing.ms }]}>
            <View style={s.rowBetween}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.hotelName} numberOfLines={1}>{b.item_name || b.name || t('Flight')}</Text>
                <Text style={s.hotelAddr}>
                  {b.reference || id || '—'} · {travel.prettyDate((b.travel_date || b.created_at || '').slice(0, 10))}
                </Text>
              </View>
              <View style={[s.statusPill, { backgroundColor: tone.bg, marginTop: 0 }]}>
                <Text style={[s.statusText, { color: tone.fg }]}>{st ? st.charAt(0).toUpperCase() + st.slice(1) : t('Pending')}</Text>
              </View>
            </View>
            <View style={[s.rowBetween, { marginTop: spacing.s }]}>
              <Text style={s.fromPrice}>{travel.money(b.amount ?? b.price, b.currency || 'USD')}</Text>
              {!cancelled && id ? (
                <TouchableOpacity onPress={() => askCancel(b)} disabled={busy === id} hitSlop={8}>
                  {busy === id ? <ActivityIndicator color="#D23B3B" /> : <Text style={s.linkRed}>{t('Cancel booking')}</Text>}
                </TouchableOpacity>
              ) : null}
            </View>
          </View>
        );
      }}
    />
  );
}

/* ================================================================== styles */

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BG },
  bar: { height: 62, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.base, gap: spacing.s },
  barTitle: { flex: 1, textAlign: 'center', fontSize: 18, fontWeight: '800', color: NAVY },
  barBtn: { width: 42, height: 42, borderRadius: 21, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', ...shadow.card },
  pad: { paddingHorizontal: spacing.base, paddingBottom: spacing.giant },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#E3E7EF' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.s },
  card: { backgroundColor: colors.surface, borderRadius: radii.xl, paddingHorizontal: spacing.base },
  section: { fontSize: 15, fontWeight: '800', color: NAVY, marginTop: spacing.xl, marginBottom: spacing.s },
  note: { fontSize: 12, color: '#8A93A8', textAlign: 'center', marginTop: spacing.m },
  link: { fontSize: 13, fontWeight: '800', color: BLUE, marginTop: 6 },
  linkRed: { fontSize: 12.5, fontWeight: '800', color: '#D23B3B' },

  hero: { height: 150, borderRadius: radii.xxl, overflow: 'hidden', backgroundColor: '#DCE6F7', marginTop: spacing.xs },
  heroImg: { position: 'absolute', top: 0, left: 0, width: '100%', height: 150 },
  heroShade: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(10,30,90,0.45)' },
  heroText: { position: 'absolute', left: spacing.base, right: spacing.base, bottom: spacing.base },
  heroTitle: { color: '#FFFFFF', fontSize: 22, fontWeight: '800', letterSpacing: -0.3 },
  heroSub: { color: 'rgba(255,255,255,0.92)', fontSize: 12.5, marginTop: 3 },

  fieldRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, paddingVertical: spacing.m },
  fieldLabel: { fontSize: 11.5, fontWeight: '700', color: GREY },
  fieldVal: { fontSize: 15, fontWeight: '800', color: NAVY, marginTop: 2 },
  fieldHint: { color: '#9AA3B5', fontWeight: '700' },

  dayChip: { width: 62, paddingVertical: spacing.s, borderRadius: radii.lg, backgroundColor: '#FFFFFF', alignItems: 'center', borderWidth: 1.5, borderColor: '#E3E7EF' },
  dayChipOn: { backgroundColor: BLUE, borderColor: BLUE },
  dayWd: { fontSize: 11, fontWeight: '700', color: GREY },
  dayNum: { fontSize: 18, fontWeight: '800', color: NAVY, marginVertical: 1 },
  dayOn: { color: '#FFFFFF' },

  stepper: { flexDirection: 'row', alignItems: 'center', gap: spacing.m },
  stepBtn: { width: 34, height: 34, borderRadius: 17, borderWidth: 1.5, borderColor: '#CFDBF5', alignItems: 'center', justifyContent: 'center', backgroundColor: '#F4F8FF' },
  stepOff: { borderColor: '#E3E7EF', backgroundColor: '#F6F7FB' },
  stepVal: { minWidth: 22, textAlign: 'center', fontSize: 16, fontWeight: '800', color: NAVY },

  guestRow: { paddingVertical: spacing.s },
  guestLabel: { fontSize: 14, fontWeight: '700', color: NAVY },
  guestSub: { fontSize: 13, color: GREY, marginLeft: spacing.m },
  addRoom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.s, paddingVertical: spacing.m, borderRadius: radii.xl, borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#BFD0F2' },
  addRoomText: { fontSize: 14, fontWeight: '800', color: BLUE },

  searchBox: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, backgroundColor: '#FFFFFF', marginHorizontal: spacing.base, marginBottom: spacing.s, borderRadius: radii.full, paddingHorizontal: spacing.base, height: 48, ...shadow.card },
  searchInput: { flex: 1, fontSize: 15, color: NAVY, paddingVertical: 0 },
  pickRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: spacing.ml, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#E3E7EF' },
  pickText: { fontSize: 15, fontWeight: '700', color: NAVY },
  pickCode: { fontSize: 12, fontWeight: '700', color: GREY },

  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.m, paddingHorizontal: spacing.xxl },
  loadingText: { fontSize: 13.5, color: GREY, textAlign: 'center', fontWeight: '600' },
  problem: { alignItems: 'center', paddingVertical: spacing.xl, marginTop: spacing.base, gap: spacing.m },
  problemText: { fontSize: 13.5, color: NAVY, textAlign: 'center', lineHeight: 19, fontWeight: '600' },
  retry: { paddingHorizontal: 20, height: 38, borderRadius: 19, backgroundColor: BLUE, alignItems: 'center', justifyContent: 'center' },
  retryText: { color: '#FFFFFF', fontWeight: '800' },

  queryLine: { marginHorizontal: spacing.base, marginBottom: spacing.xs, backgroundColor: '#E9F1FF', borderRadius: radii.full, paddingHorizontal: spacing.base, paddingVertical: 7 },
  queryText: { fontSize: 12.5, fontWeight: '700', color: NAVY, textAlign: 'center' },
  count: { fontSize: 13, fontWeight: '800', color: NAVY },
  sortChip: { paddingHorizontal: spacing.m, paddingVertical: 6, borderRadius: radii.full, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E3E7EF' },
  sortOn: { backgroundColor: BLUE, borderColor: BLUE },
  sortText: { fontSize: 11.5, fontWeight: '800', color: NAVY },

  hotelCard: { flexDirection: 'row', gap: spacing.m, backgroundColor: colors.surface, borderRadius: radii.xl, padding: spacing.ms, marginBottom: spacing.ms },
  hotelPhoto: { width: 104, height: 118, borderRadius: radii.lg },
  bookPhoto: { width: 76, height: 76, borderRadius: radii.lg },
  photoEmpty: { backgroundColor: '#E8EDF6', alignItems: 'center', justifyContent: 'center' },
  hotelName: { fontSize: 14.5, fontWeight: '800', color: NAVY, marginBottom: 3 },
  hotelAddr: { fontSize: 12, color: GREY, marginTop: 4 },
  hotelFoot: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: 'auto', paddingTop: spacing.s, gap: spacing.s },
  fromLabel: { fontSize: 10.5, color: GREY, fontWeight: '700' },
  fromPrice: { fontSize: 15, fontWeight: '800', color: BLUE },
  perStay: { flexShrink: 1, fontSize: 10.5, color: GREY, textAlign: 'right' },

  photoBar: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.base, paddingTop: spacing.s },
  photoCount: { backgroundColor: 'rgba(10,30,90,0.6)', paddingHorizontal: spacing.m, paddingVertical: 5, borderRadius: radii.full },
  photoCountText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  sheetBody: { backgroundColor: BG, marginTop: -22, borderTopLeftRadius: radii.card, borderTopRightRadius: radii.card, paddingHorizontal: spacing.base, paddingTop: spacing.xl },
  h1: { fontSize: 21, fontWeight: '800', color: NAVY, letterSpacing: -0.3 },
  placeRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.s, marginTop: spacing.s },
  placeSub: { flex: 1, fontSize: 12.5, color: GREY, lineHeight: 17 },
  timesRow: { flexDirection: 'row', gap: spacing.m, marginTop: spacing.base },
  timeBox: { flex: 1, backgroundColor: '#FFFFFF', borderRadius: radii.lg, padding: spacing.m, ...shadow.card },
  timeVal: { fontSize: 14, fontWeight: '800', color: NAVY, marginTop: 3 },
  timeSub: { fontSize: 11.5, color: GREY, marginTop: 2 },
  about: { fontSize: 13, color: '#3A4560', lineHeight: 19 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s },
  facChip: { backgroundColor: '#FFFFFF', borderRadius: radii.full, paddingHorizontal: spacing.m, paddingVertical: 6, borderWidth: 1, borderColor: '#E3E7EF' },
  facText: { fontSize: 11.5, fontWeight: '700', color: NAVY },

  roomCard: { paddingVertical: spacing.base, marginBottom: spacing.ms },
  optName: { fontSize: 14.5, fontWeight: '800', color: NAVY },
  optNote: { fontSize: 12, color: GREY, marginTop: 4, lineHeight: 17 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: spacing.s },
  tag: { fontSize: 10.5, fontWeight: '800', color: GREY, backgroundColor: '#EEF1F6', paddingHorizontal: 8, paddingVertical: 3, borderRadius: radii.full, overflow: 'hidden' },
  tagGreen: { color: '#16955A', backgroundColor: '#E7F7EF' },
  tagAmber: { color: '#B07600', backgroundColor: '#FFF3D6' },
  tagBlue: { color: BLUE, backgroundColor: '#E9F1FF' },
  taxNote: { fontSize: 11, color: GREY, marginTop: 2 },
  selectBtn: { backgroundColor: BLUE, paddingHorizontal: spacing.xl, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  selectText: { color: '#FFFFFF', fontWeight: '800', fontSize: 14 },

  notice: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, backgroundColor: '#FFF3D6', borderRadius: radii.lg, padding: spacing.m, marginTop: spacing.m },
  noticeText: { flex: 1, fontSize: 12.5, fontWeight: '700', color: '#7A5300' },
  billRow: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.m, paddingVertical: 6 },
  billKey: { fontSize: 12.5, color: GREY },
  billVal: { flex: 1, fontSize: 12.5, fontWeight: '700', color: NAVY, textAlign: 'right' },
  billTotal: { borderTopWidth: 1, borderTopColor: '#E3E7EF', marginTop: spacing.s, paddingTop: spacing.m },
  billTotalKey: { fontSize: 15, fontWeight: '800', color: NAVY },
  billTotalVal: { fontSize: 17, fontWeight: '800', color: BLUE },
  policyLine: { fontSize: 12.5, color: NAVY, marginTop: spacing.s, lineHeight: 18 },
  rule: { fontSize: 11.5, color: GREY, marginTop: spacing.s, lineHeight: 16 },

  titleChip: { paddingHorizontal: spacing.base, paddingVertical: 6, borderRadius: radii.full, borderWidth: 1.5, borderColor: '#D5DDEC' },
  titleOn: { backgroundColor: BLUE, borderColor: BLUE },
  titleText: { fontSize: 13, fontWeight: '800', color: NAVY },
  input: { height: 48, borderRadius: radii.lg, borderWidth: 1.5, borderColor: '#E3E7EF', paddingHorizontal: spacing.m, fontSize: 14.5, color: NAVY, marginTop: spacing.s, backgroundColor: '#FBFCFE' },
  inputBad: { borderColor: colors.error },
  formErr: { fontSize: 12.5, color: colors.error, marginTop: spacing.m, textAlign: 'center' },
  payRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, paddingVertical: spacing.base, borderWidth: 1.5, borderColor: BLUE },
  payIcon: { width: 44, height: 44, borderRadius: 12, backgroundColor: '#F1F5FD', alignItems: 'center', justifyContent: 'center' },
  secure: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: spacing.m },
  secureText: { fontSize: 12, color: '#8A93A8' },

  doneHead: { alignItems: 'center', paddingTop: spacing.s, paddingBottom: spacing.base },
  check: { width: 64, height: 64, borderRadius: 32, backgroundColor: BLUE, alignItems: 'center', justifyContent: 'center', borderWidth: 6, borderColor: '#D9E6FF' },
  doneTitle: { fontSize: 19, fontWeight: '800', color: NAVY, marginTop: spacing.m, textAlign: 'center' },
  statusPill: { marginTop: spacing.s, paddingHorizontal: spacing.m, paddingVertical: 4, borderRadius: radii.full },
  statusText: { fontSize: 11.5, fontWeight: '800' },
  cancelBtn: { height: 50, borderRadius: radii.cta, borderWidth: 1.5, borderColor: '#F2B8B8', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  cancelText: { color: '#D23B3B', fontWeight: '800', fontSize: 15 },
});

/* shared with FlightScreens.tsx so both travel modules look the same */
export { Bar as TravelBar, Stepper as TravelStepper, Problem as TravelProblem, Loading as TravelLoading, errText as travelErrText };
export { STATUS_TONE as TRAVEL_STATUS_TONE, statusWords as travelStatusWords, s as travelStyles };
export const TRAVEL_COLORS = { NAVY, BLUE, BG, GREY };
export const TRAVEL_DATES = { DAY, WD, MON, dayLabel };


import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, View } from 'react-native';
import { NavigationContainer, DefaultTheme } from '@react-navigation/native';
import { flushPendingLink, navigationRef, openLink } from './linking';
import { initPush, stopPush } from '../services/push';
import type { PushMessage } from '../services/push';
import { linkFrom } from '../services/push';
import PushBanner from '../components/PushBanner';
import { ModalHost } from '../components/AppModal';
import { trackDailyLogin } from '../services/xpTracker';
import { prefetchCatalog } from '../services/catalog';
import { loadLang } from '../i18n';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import AuthNavigator from './AuthNavigator';
import MainTabsNavigator from './MainTabsNavigator';
import AccountScreen from '../screens/app/AccountScreen';
import MarketplaceScreen from '../screens/app/MarketplaceScreen';
import StoreScreen from '../screens/app/StoreScreen';
import ProductScreen from '../screens/app/ProductScreen';
import CartScreen from '../screens/app/CartScreen';
import CheckoutScreen from '../screens/app/CheckoutScreen';
import OrderPlacedScreen from '../screens/app/OrderPlacedScreen';
import TrackOrderScreen from '../screens/app/TrackOrderScreen';
import SocialScreen from '../screens/social/SocialScreen';
import WebAppScreen from '../screens/app/WebAppScreen';
import { ENV } from '../config/env';

/** H5 host for Social / Marketplace (env USE_WEB_*) — one screen under several route names. */
const WebApp: React.ComponentType<any> = WebAppScreen;
import MerchantScreen from '../screens/social/MerchantScreen';
import { CashbackScreen, CouponsScreen, DiscountsScreen, LoyaltyScreen, OffersScreen } from '../screens/app/OfferScreens';
import { CashbackHistoryScreen, GiftCardsScreen, ReferralScreen } from '../screens/app/MarketingScreens';
import { AchievementsScreen, LeaderboardScreen } from '../screens/app/GamificationScreens';
import BaasTransactionsScreen from '../screens/app/TransactionsScreen';
import { CardStatusScreen, ForgotCardPinScreen, PreAuthScreen, ProfileDetailsScreen, SamilgoTransactionsScreen, TransactionLimitScreen } from '../screens/app/SamilgoProfileScreens';
import CardsScreen from '../screens/app/CardsScreen';
import MarketCategoryScreen from '../screens/app/MarketCategoryScreen';
import CardDetailScreen from '../screens/app/CardDetailScreen';
import GetCardScreen from '../screens/app/GetCardScreen';
import RequestCardScreen from '../screens/app/RequestCardScreen';
import AddCardScreen from '../screens/app/AddCardScreen';
import LinkCardScreen from '../screens/app/LinkCardScreen';
import TravelScreen, { TravelDoneScreen, TravelPayScreen, TravelSelectScreen } from '../screens/app/TravelScreen';
import { HotelBookingScreen, HotelBookingsScreen, HotelResultsScreen, HotelReviewScreen, HotelRoomsScreen } from '../screens/app/HotelScreens';
import { FlightDoneScreen, FlightResultsScreen, FlightReviewScreen } from '../screens/app/FlightScreens';
import SamilgoRequestCardScreen from '../screens/app/SamilgoRequestCardScreen';
import OpenAccountScreen from '../screens/app/OpenAccountScreen';
import CashScreen from '../screens/app/CashScreen';
import VisaDirectScreen from '../screens/app/VisaDirectScreen';
import InvoicesScreen from '../screens/app/InvoicesScreen';
import WhatsAppBankingScreen from '../screens/app/WhatsAppBankingScreen';
import B2BScreen from '../screens/app/B2BScreen';
import TwoFactorScreen from '../screens/app/TwoFactorScreen';
import SendMoneyScreen from '../screens/app/SendMoneyScreen';
import TransferAmountScreen from '../screens/app/TransferAmountScreen';
import TransferReceiptScreen from '../screens/app/TransferReceiptScreen';
import ScanQrScreen from '../screens/app/ScanQrScreen';
import PayCodeScreen from '../screens/app/PayCodeScreen';
import PayMerchantScreen from '../screens/app/PayMerchantScreen';
import SamilgoMerchantPayScreen from '../screens/app/SamilgoMerchantPayScreen';
import SamilgoMerchantWebScreen from '../screens/app/SamilgoMerchantWebScreen';
import PayReceiptScreen from '../screens/app/PayReceiptScreen';
import TermsScreen from '../screens/app/TermsScreen';
import NotificationsScreen from '../screens/app/NotificationsScreen';
import { useAppDispatch, useAppSelector } from '../store';
import { logout, restoreSession } from '../store/authSlice';
import { keepSessionAlive, onSessionExpired } from '../api/httpClient';
import { showAlert } from '../components/AppModal';
import { keyStore } from '../security/keyStore';
import SessionGuard from '../security/SessionGuard';
import { getDeviceNo } from '../utils/device';
import { colors } from '../theme';
import type { AppStackParamList } from './types';

const AppStack = createNativeStackNavigator<AppStackParamList>();

const navTheme = {
  ...DefaultTheme,
  colors: { ...DefaultTheme.colors, background: colors.background, primary: colors.primary },
};


/** A Samilgo (Mobile PIN) session gets the old app's transaction report; a BaaS session keeps /transactions. */
function TransactionsScreen(props: any) {
  const semOnly = useAppSelector(st => st.auth.semOnly);
  return semOnly ? <SamilgoTransactionsScreen /> : <BaasTransactionsScreen {...props} />;
}

export default function RootNavigator() {
  const isAuthenticated = useAppSelector(s => s.auth.isAuthenticated);
  const mobile = useAppSelector(s => s.session.user?.phone);
  const userId = useAppSelector(s => s.session.user?.id);
  const dispatch = useAppDispatch();
  const [ready, setReady] = useState(false);
  /** a push that arrived while the app was open — shown as an in-app banner */
  const [banner, setBanner] = useState<PushMessage | null>(null);
  const authRef = useRef(isAuthenticated);
  authRef.current = isAuthenticated;

  // countries / banks / currencies: warm the live catalogue once so every picker opens populated
  useEffect(() => {
    prefetchCatalog();
    loadLang();
  }, []);

  useEffect(() => {
    (async () => {
      await keyStore.restore();
      await getDeviceNo(); // ensure a stable device_no exists
      // BaaS: a stored cp_token that /me still accepts re-opens the session
      await dispatch(restoreSession()).catch(() => {});
      setReady(true);
    })();
  }, [dispatch]);

  // appopay:// links — from the OS (cold start + while running) and from push notifications
  const handleUrl = useCallback((url: string) => {
    openLink(url, authRef.current);
  }, []);

  useEffect(() => {
    Linking.getInitialURL()
      .then(url => url && handleUrl(url))
      .catch(() => {});
    const sub = Linking.addEventListener('url', e => handleUrl(e.url));
    return () => sub.remove();
  }, [handleUrl]);

  // A link that arrived before sign-in is kept (never cleared here: `mobile` can change while the
  // session is still restoring, which re-runs this effect) and opened once signed in + mounted.
  useEffect(() => {
    if (!isAuthenticated) {
      stopPush();
      return;
    }
    flushPendingLink(true);
    initPush({ userId, mobile, onOpenUrl: handleUrl, onForeground: setBanner });
  }, [isAuthenticated, mobile, userId, handleUrl]);

  // Samilgo session: renewed on a timer in httpClient; when it can no longer be renewed (expired, or the same
  // account signed in elsewhere) the customer is signed out with a clear reason instead of failing screen by screen.
  useEffect(() => {
    let shown = false;
    onSessionExpired(reason => {
      if (shown || !authRef.current) return;
      shown = true;
      dispatch(logout());
      showAlert('Session ended', reason);
    });
    const sub = AppState.addEventListener('change', st => {
      if (st === 'active') {
        shown = false;
        keepSessionAlive().catch(() => {});
      }
    });
    return () => {
      onSessionExpired(null);
      sub.remove();
    };
  }, [dispatch]);

  // AppO Rewards: the daily "login + action" XP / streak tick, once per day per customer.
  useEffect(() => {
    if (isAuthenticated && userId) trackDailyLogin(userId);
  }, [isAuthenticated, userId]);

  // Launch: a plain white screen while the session restores, then straight to Onboarding / Home.
  if (!ready) {
    return <View style={{ flex: 1, backgroundColor: '#FFFFFF' }} />;
  }

  return (
    <SessionGuard enabled={isAuthenticated}>
    <NavigationContainer ref={navigationRef} theme={navTheme} onReady={() => flushPendingLink(authRef.current)}>
      {isAuthenticated ? (
        <AppStack.Navigator screenOptions={{ headerShown: false }}>
          <AppStack.Screen name="Tabs" component={MainTabsNavigator} />
          <AppStack.Screen name="Account" component={AccountScreen} />
          <AppStack.Screen name="Marketplace" component={ENV.USE_WEB_MARKETPLACE ? WebApp : MarketplaceScreen} />
          <AppStack.Screen name="Store" component={ENV.USE_WEB_MARKETPLACE ? WebApp : StoreScreen} />
          <AppStack.Screen name="Product" component={ENV.USE_WEB_MARKETPLACE ? WebApp : ProductScreen} />
          <AppStack.Screen name="Cart" component={CartScreen} />
          <AppStack.Screen name="Checkout" component={CheckoutScreen} />
          <AppStack.Screen name="OrderPlaced" component={OrderPlacedScreen} options={{ gestureEnabled: false }} />
          <AppStack.Screen name="TrackOrder" component={TrackOrderScreen} />
          <AppStack.Screen name="Social" component={ENV.USE_WEB_SOCIAL ? WebApp : SocialScreen} />
          <AppStack.Screen name="Merchant" component={ENV.USE_WEB_SOCIAL ? WebApp : MerchantScreen} />
          <AppStack.Screen name="Cashback" component={CashbackScreen} />
          <AppStack.Screen name="Discounts" component={DiscountsScreen} />
          <AppStack.Screen name="Coupons" component={CouponsScreen} />
          <AppStack.Screen name="Offers" component={OffersScreen} />
          <AppStack.Screen name="Loyalty" component={LoyaltyScreen} />
          <AppStack.Screen name="GiftCards" component={GiftCardsScreen} />
          <AppStack.Screen name="Achievements" component={AchievementsScreen} />
          <AppStack.Screen name="Leaderboard" component={LeaderboardScreen} />
          <AppStack.Screen name="Referral" component={ReferralScreen} />
          <AppStack.Screen name="CashbackHistory" component={CashbackHistoryScreen} />
          <AppStack.Screen name="Transactions" component={TransactionsScreen} />
          <AppStack.Screen name="ProfileDetails" component={ProfileDetailsScreen} />
          <AppStack.Screen name="CardStatus" component={CardStatusScreen} />
          <AppStack.Screen name="ForgotCardPin" component={ForgotCardPinScreen} />
          <AppStack.Screen name="PreAuth" component={PreAuthScreen as any} />
          <AppStack.Screen name="TransactionLimit" component={TransactionLimitScreen} />
          <AppStack.Screen name="Cards" component={CardsScreen} />
          <AppStack.Screen name="MarketCategory" component={ENV.USE_WEB_MARKETPLACE ? WebApp : MarketCategoryScreen} />
          <AppStack.Screen name="CardDetail" component={CardDetailScreen} />
          <AppStack.Screen name="GetCard" component={GetCardScreen} />
          <AppStack.Screen name="RequestCard" component={RequestCardScreen} />
          <AppStack.Screen name="AddCard" component={AddCardScreen} />
          <AppStack.Screen name="LinkCard" component={LinkCardScreen} />
          <AppStack.Screen name="Travel" component={TravelScreen} />
          <AppStack.Screen name="TravelSelect" component={TravelSelectScreen} />
          <AppStack.Screen name="TravelPay" component={TravelPayScreen} />
          <AppStack.Screen name="TravelDone" component={TravelDoneScreen} />
          <AppStack.Screen name="HotelResults" component={HotelResultsScreen} />
          <AppStack.Screen name="HotelRooms" component={HotelRoomsScreen} />
          <AppStack.Screen name="HotelReview" component={HotelReviewScreen} />
          <AppStack.Screen name="HotelBooking" component={HotelBookingScreen} />
          <AppStack.Screen name="HotelBookings" component={HotelBookingsScreen} />
          <AppStack.Screen name="FlightResults" component={FlightResultsScreen} />
          <AppStack.Screen name="FlightReview" component={FlightReviewScreen} />
          <AppStack.Screen name="FlightDone" component={FlightDoneScreen} />
          <AppStack.Screen name="RequestWallet" component={SamilgoRequestCardScreen} />
          <AppStack.Screen name="OpenAccount" component={OpenAccountScreen} />
          <AppStack.Screen name="Cash" component={CashScreen} />
          <AppStack.Screen name="VisaDirect" component={VisaDirectScreen} />
          <AppStack.Screen name="Invoices" component={InvoicesScreen} />
          <AppStack.Screen name="WhatsAppBanking" component={WhatsAppBankingScreen} />
          <AppStack.Screen name="B2B" component={B2BScreen} />
          <AppStack.Screen name="TwoFactor" component={TwoFactorScreen} />
          <AppStack.Screen name="SendMoney" component={SendMoneyScreen} />
          <AppStack.Screen name="TransferAmount" component={TransferAmountScreen} />
          <AppStack.Screen
            name="TransferReceipt"
            component={TransferReceiptScreen}
            options={{ gestureEnabled: false }}
          />
          <AppStack.Screen
            name="ScanQr"
            component={ScanQrScreen}
            options={{ animation: 'slide_from_bottom' }}
          />
          <AppStack.Screen name="PayCode" component={PayCodeScreen} />
          <AppStack.Screen name="Terms" component={TermsScreen} />
          <AppStack.Screen name="Notifications" component={NotificationsScreen} />
          <AppStack.Screen name="PayMerchant" component={PayMerchantScreen} />
          <AppStack.Screen name="MerchantPay" component={SamilgoMerchantPayScreen} />
          <AppStack.Screen name="MerchantPayWeb" component={SamilgoMerchantWebScreen} />
          <AppStack.Screen
            name="PayReceipt"
            component={PayReceiptScreen}
            options={{ gestureEnabled: false }}
          />
        </AppStack.Navigator>
      ) : (
        <AuthNavigator />
      )}
    </NavigationContainer>
    <PushBanner
      message={banner}
      onDismiss={() => setBanner(null)}
      onOpen={() => {
        const url = linkFrom(banner);
        setBanner(null);
        if (url) handleUrl(url);
      }}
    />
    {/* the app's own dialog, in place of the OS Alert — `showAlert()` renders through this host,
        so even non-component code (utils/whatsapp.ts, thunks) can talk to the customer */}
    <ModalHost />
    {/* on-device console (debug builds only) — the test phone cannot hold a Metro/DevTools link */}
    </SessionGuard>
  );
}

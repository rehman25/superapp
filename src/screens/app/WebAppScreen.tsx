// screens/app/WebAppScreen.tsx — AppO Social + Marketplace as H5 (client decision 2026-09-27, Moe:
// "marketplace and social should be H5 — web pages loaded from the server; the app only calls APIs
// for data"). One screen hosts both. It is registered under the existing route names (Social,
// Merchant, Marketplace, Store, Product, MarketCategory) while ENV.USE_WEB_* is on, so every
// navigate() call and appopay:// deep link keeps working: the route params become query params on
// the web URL (docs/17-webview-h5-bridge-for-moe.md is the contract the pages are built against).
//
// What the app gives the page:
//   • the customer's session — cp_token / cp_refresh_token / cp_user in localStorage before the
//     page's own scripts run (main frame only), plus window.AppO { token, refreshToken, user, … };
//   • a bridge (window.AppO.* → ReactNativeWebView.postMessage) for what must stay native: scan
//     (Scan & Pay camera), navigate to a whitelisted native screen, close, openUrl (WhatsApp / tel /
//     external links), share, title, token (re-request after a silent refresh).
// Only the BaaS hosts load inside the WebView; any other link opens outside, so the injected
// session never reaches a third-party page. The native screens stay in the tree — flip the flags
// in env.ts to go back to them.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Linking, Platform, Share, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import ReactNativeBlobUtil from 'react-native-blob-util';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import type { WebViewMessageEvent, WebViewNavigation } from 'react-native-webview';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import DeviceInfo from 'react-native-device-info';
import BackButton from '../../components/BackButton';
import Icon from '../../components/Icon';
import PrimaryButton from '../../components/PrimaryButton';
import { colors, radii, spacing } from '../../theme';
import { ENV } from '../../config/env';
import { baasToken } from '../../api/baas';
import { useAppSelector } from '../../store';
import { countryFromPhone } from '../../data/discover';
import type { AppStackParamList } from '../../navigation/types';

type WebRoute = 'Social' | 'Merchant' | 'Marketplace' | 'Store' | 'Product' | 'MarketCategory';
type Props = NativeStackScreenProps<AppStackParamList, WebRoute>;

/** RN's URL polyfill throws on `.host`, so parse it by hand. */
function hostOf(url: string): string {
  const m = /^https?:\/\/([^/?#]+)/i.exec(url || '');
  return m ? m[1].toLowerCase() : '';
}

/** Hosts allowed inside the WebView — the injected session must not reach anyone else. */
const ALLOWED_HOSTS = Array.from(
  new Set(
    [ENV.SOCIAL_WEB_URL, ENV.MARKETPLACE_WEB_URL, ENV.BAAS_BASE_URL, ENV.BAAS_BASE_URL_UAT, ENV.BAAS_BASE_URL_PROD]
      .map(hostOf)
      .filter(Boolean),
  ),
);

/** Native screens the page may open via { type: 'navigate', route, params }. */
const NATIVE_ROUTES = new Set([
  'ScanQr', 'PayCode', 'Pay', 'Cards', 'Transactions', 'SendMoney', 'Invoices', 'Coupons', 'Loyalty',
  'Cashback', 'Offers', 'Discounts', 'Achievements', 'Leaderboard', 'Notifications', 'TrackOrder',
  'Account', 'GiftCards', 'Referral', 'CashbackHistory',
  // the native marketplace (USE_WEB_MARKETPLACE is off) — the Social page routes its shop links here
  'Marketplace', 'Store', 'Product', 'MarketCategory',
]);

function query(params: Record<string, string | number | undefined>): string {
  const parts = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  return parts.length ? `?${parts.join('&')}` : '';
}

/** Where the pages live: inside the app (repo `web/` — copied to android assets by the `copyWebPages`
 *  gradle task, and added to the iOS app bundle as the `web` folder reference in Xcode) or on BaaS —
 *  `ENV.WEB_MODE`. */
const BUNDLED =
  Platform.OS === 'ios' ? `file://${ReactNativeBlobUtil.fs.dirs.MainBundleDir}/web/` : 'file:///android_asset/web/';
const SOCIAL_URL = ENV.WEB_MODE === 'bundled' ? `${BUNDLED}social/index.html` : ENV.SOCIAL_WEB_URL;
const MARKET_URL = ENV.WEB_MODE === 'bundled' ? `${BUNDLED}marketplace/index.html` : ENV.MARKETPLACE_WEB_URL;

/** Route → web page + query. `embedded=1` tells the page it runs inside the app (hide its own chrome);
 *  `country` is the customer's discovery country (Social lists are filtered by it server-side). */
function targetFor(name: string, params: any, country?: string): { url: string; title: string } {
  const common = { embedded: 1, platform: Platform.OS, app: DeviceInfo.getVersion(), country };
  switch (name) {
    case 'Merchant':
      return {
        url: SOCIAL_URL + query({ ...common, post: params?.id, comments: params?.comments ? 1 : undefined }),
        title: 'AppO Social',
      };
    case 'Store':
      return { url: MARKET_URL + query({ ...common, merchant: params?.merchantId }), title: 'Store' };
    case 'Product':
      return {
        url: MARKET_URL + query({ ...common, merchant: params?.merchantId, product: params?.productId }),
        title: 'Product',
      };
    case 'MarketCategory':
      return { url: MARKET_URL + query({ ...common, category: params?.category }), title: 'Marketplace' };
    case 'Marketplace':
      return { url: MARKET_URL + query(common), title: 'Marketplace' };
    case 'Social':
    default:
      return { url: SOCIAL_URL + query({ ...common, tab: params?.tab }), title: 'AppO Social' };
  }
}

/** a request may load inside the WebView: the bundled pages or the BaaS hosts */
function allowedInside(url: string): boolean {
  // iOS may report the bundle path as /private/var/… or /var/…, so match the app's own web folder by its tail
  const bundled = url.startsWith(BUNDLED) || (Platform.OS === 'ios' && url.startsWith('file://') && url.includes('.app/web/'));
  return bundled || ALLOWED_HOSTS.includes(hostOf(url));
}

const samePage = (a: string, b: string) => a.split('?')[0].replace(/\/+$/, '') === b.split('?')[0].replace(/\/+$/, '');

export default function WebAppScreen({ navigation, route }: Props) {
  const user = useAppSelector(s => s.session.user);
  const target = useMemo(() => targetFor(route.name, route.params, countryFromPhone(user?.phone)), [route.name, route.params, user?.phone]);
  const web = useRef<React.ComponentRef<typeof WebView>>(null);
  const [title, setTitle] = useState(target.title);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState<string | null>(null);
  const [canGoBack, setCanGoBack] = useState(false);
  const [gen, setGen] = useState(0); // bump to reload from scratch

  // Session handover — runs before the page's own scripts, main frame only.
  const bootstrap = useMemo(() => {
    const token = baasToken.get();
    const refresh = baasToken.getRefresh();
    const u = user
      ? JSON.stringify({ id: user.id, phone: user.phone, full_name: user.full_name, email: user.email, kyc_status: user.kyc_status })
      : null;
    return `(function(){
      try {
        var t = ${JSON.stringify(token)}, r = ${JSON.stringify(refresh)}, u = ${JSON.stringify(u)};
        if (t) { localStorage.setItem('cp_token', t); localStorage.setItem('appo_token', t); }
        if (r) { localStorage.setItem('cp_refresh_token', r); }
        if (u) { localStorage.setItem('cp_user', u); }
        var post = function(m){ if (window.ReactNativeWebView) { window.ReactNativeWebView.postMessage(JSON.stringify(m)); } };
        window.AppO = {
          platform: 'android', app: ${JSON.stringify(DeviceInfo.getVersion())}, embedded: true,
          token: t, refreshToken: r, user: u ? JSON.parse(u) : null,
          post: post,
          scan: function(){ post({ type: 'scan' }); },
          close: function(){ post({ type: 'close' }); },
          navigate: function(route, params){ post({ type: 'navigate', route: route, params: params || {} }); },
          openUrl: function(url){ post({ type: 'openUrl', url: url }); },
          share: function(message, url){ post({ type: 'share', message: message, url: url }); },
          setTitle: function(title){ post({ type: 'title', title: title }); },
          requestToken: function(){ post({ type: 'token' }); }
        };
      } catch (e) {}
      true;
    })();`;
  }, [user]);

  const onMessage = useCallback(
    (e: WebViewMessageEvent) => {
      let msg: any;
      try {
        msg = JSON.parse(e.nativeEvent.data);
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object') return;
      const nav = navigation as any;
      switch (msg.type) {
        case 'scan':
          nav.navigate('ScanQr');
          break;
        case 'close':
          navigation.goBack();
          break;
        case 'title':
          if (typeof msg.title === 'string' && msg.title.trim()) setTitle(msg.title.trim().slice(0, 40));
          break;
        case 'navigate':
          if (typeof msg.route === 'string' && NATIVE_ROUTES.has(msg.route)) nav.navigate(msg.route, msg.params ?? undefined);
          break;
        case 'openUrl':
          if (typeof msg.url === 'string' && /^(https?:|whatsapp:|tel:|mailto:)/i.test(msg.url)) Linking.openURL(msg.url).catch(() => {});
          break;
        case 'share':
          if (typeof msg.message === 'string') Share.share({ message: msg.url ? `${msg.message} ${msg.url}` : msg.message }).catch(() => {});
          break;
        case 'token': {
          const t = baasToken.get();
          web.current?.injectJavaScript(`window.AppO && window.AppO.onToken && window.AppO.onToken(${JSON.stringify(t)}); true;`);
          break;
        }
        default:
          break;
      }
    },
    [navigation],
  );

  // Hardware back: page history first, then the screen.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (canGoBack && web.current) {
        web.current.goBack();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [canGoBack]);

  const onNav = useCallback((n: WebViewNavigation) => setCanGoBack(n.canGoBack), []);

  function reload() {
    setFailed(null);
    setLoading(true);
    setGen(g => g + 1);
  }

  // The Social page draws the client's own app bar (logo · country · bell · avatar), so the native
  // header would be a second one — hide it there and let the hardware back / the page's own nav drive.
  const ownChrome = route.name === 'Social';

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={[styles.bar, ownChrome && styles.barHidden]}>
        <BackButton onPress={() => (canGoBack && web.current ? web.current.goBack() : navigation.goBack())} />
        <Text style={styles.barTitle} numberOfLines={1}>
          {title}
        </Text>
        <TouchableOpacity style={styles.round} onPress={reload} hitSlop={8} accessibilityLabel="Reload">
          <Text style={styles.reload}>↻</Text>
        </TouchableOpacity>
      </View>

      <View style={{ flex: 1 }}>
        {failed ? (
          <View style={styles.errorWrap}>
            <View style={styles.errorCard}>
              <View style={styles.errorIcon}>
                <Icon name="alert" size={22} color={colors.error} />
              </View>
              <Text style={styles.errorTitle}>Couldn't load {target.title}</Text>
              <Text style={styles.errorMsg}>{failed}</Text>
              <PrimaryButton title="Try again" onPress={reload} style={{ marginTop: spacing.base, alignSelf: 'stretch' }} />
              <TouchableOpacity onPress={() => navigation.goBack()} hitSlop={8} style={{ marginTop: spacing.m }}>
                <Text style={styles.errorBack}>Go back</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <WebView
            key={gen}
            ref={web}
            source={{ uri: target.url }}
            allowingReadAccessToURL={BUNDLED}
            style={styles.web}
            javaScriptEnabled
            domStorageEnabled
            sharedCookiesEnabled
            thirdPartyCookiesEnabled={false}
            setSupportMultipleWindows={false}
            allowsBackForwardNavigationGestures
            pullToRefreshEnabled
            allowsInlineMediaPlayback
            mediaPlaybackRequiresUserAction={false}
            mediaCapturePermissionGrantType="grant"
            originWhitelist={['https://*', 'file://*']}
            allowFileAccess
            allowFileAccessFromFileURLs
            allowUniversalAccessFromFileURLs
            injectedJavaScriptBeforeContentLoaded={bootstrap}
            injectedJavaScriptBeforeContentLoadedForMainFrameOnly
            onMessage={onMessage}
            onNavigationStateChange={onNav}
            onShouldStartLoadWithRequest={req => {
              if (allowedInside(req.url)) return true;
              // anything else leaves the WebView (system browser / WhatsApp / dialer)
              Linking.openURL(req.url).catch(() => {});
              return false;
            }}
            onLoadStart={() => setLoading(true)}
            onLoadEnd={() => setLoading(false)}
            onError={e => {
              setLoading(false);
              setFailed(e.nativeEvent.description || 'The page could not be loaded. Check your connection and try again.');
            }}
            onHttpError={e => {
              // the page itself answered 4xx/5xx (e.g. not deployed yet) — say so instead of showing a blank
              const { url, statusCode } = e.nativeEvent;
              if (statusCode >= 400 && samePage(url, target.url)) {
                setLoading(false);
                setFailed(`The server answered ${statusCode}. This page is not available right now.`);
              }
            }}
            onRenderProcessGone={() => setFailed('The page stopped responding. Please try again.')}
          />
        )}
        {loading && !failed ? (
          <View style={styles.loading} pointerEvents="none">
            <ActivityIndicator color={colors.primary} />
            <Text style={styles.loadingText}>Loading {target.title}…</Text>
          </View>
        ) : null}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 60, paddingHorizontal: spacing.base, gap: spacing.m },
  barHidden: { height: 0, overflow: 'hidden', paddingVertical: 0 },
  round: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surfaceCircle, alignItems: 'center', justifyContent: 'center' },
  reload: { fontSize: 20, lineHeight: 22, color: colors.textInput, fontWeight: '700' },
  barTitle: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '700', color: colors.textBlack },
  web: { flex: 1, backgroundColor: colors.background },
  loading: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
    gap: spacing.m,
  },
  loadingText: { fontSize: 13, color: colors.textSecondary },
  errorWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  errorCard: { alignSelf: 'stretch', alignItems: 'center', padding: spacing.xxl, borderRadius: radii.xxl, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  errorIcon: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.primaryTint, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.m },
  errorTitle: { fontSize: 16, fontWeight: '700', color: colors.textPrimary, textAlign: 'center' },
  errorMsg: { fontSize: 13, lineHeight: 19, color: colors.textSecondary, textAlign: 'center', marginTop: spacing.s },
  errorBack: { fontSize: 13, fontWeight: '600', color: colors.primary },
});

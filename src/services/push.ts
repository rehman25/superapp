// services/push.ts — Firebase Cloud Messaging, per the Push Notification API guide (v1.0,
// 2026-09-23, Firebase project baas-f33b4):
//   • after login (and on every token refresh) the device is registered with
//     POST /api/v1/push/register { user_id, fcm_token, device_type, app_version };
//   • the backend then sends badge / reward / payment / order / streak pushes whose `data.type`
//     says where to go — badge, reward and streak open AppO Rewards, payment opens Transactions,
//     order opens that order; a `data.url` deep link (appopay://…) is honoured first when present;
//   • a push that arrives while the app is open is handed to the caller for an in-app banner.
// The legacy switch call (mobile_app_update_firebase_device_token) is kept as a best-effort extra.
//
// Needs android/app/google-services.json from the Firebase console (Android app `com.stuffrs.superapp` in
// project baas-f33b4). Without it the Firebase app never initialises, getMessaging() throws, and
// everything here degrades to "push disabled".

import { PermissionsAndroid, Platform } from 'react-native';
import DeviceInfo from 'react-native-device-info';
import {
  getInitialNotification,
  getMessaging,
  getToken,
  onMessage,
  onNotificationOpenedApp,
  onTokenRefresh,
  requestPermission,
  setBackgroundMessageHandler,
} from '@react-native-firebase/messaging';
import { portal } from './portalApi';
import { updateFcmToken } from './authService';

type Unsubscribe = () => void;
let subscriptions: Unsubscribe[] = [];

export interface PushMessage {
  notification?: { title?: string; body?: string } | null;
  data?: Record<string, unknown>;
}

/** Where a push should take the customer — an appopay:// link, from `data.url` or from `data.type`. */
export function linkFrom(msg: PushMessage | null | undefined): string | null {
  const d = msg?.data || {};
  const url = d.url || d.link || d.deep_link || d.deepLink;
  if (url) return String(url);
  switch (String(d.type || '').toLowerCase()) {
    case 'badge':
    case 'reward':
    case 'streak':
      return 'appopay://rewards';
    case 'payment':
      return 'appopay://transactions';
    case 'order': {
      const id = d.order_id ?? d.orderId;
      return id != null && String(id) ? `appopay://order/${encodeURIComponent(String(id))}` : 'appopay://transactions';
    }
    default:
      return null;
  }
}

async function registerToken(token: string, userId?: string | null, mobile?: string | null) {
  if (userId) {
    await portal.push
      .register({
        user_id: userId,
        fcm_token: token,
        device_type: Platform.OS === 'ios' ? 'ios' : 'android',
        app_version: DeviceInfo.getVersion(),
      })
      .catch(() => {});
  }
  if (mobile) await updateFcmToken(mobile, token).catch(() => {});
}

/** Call once the customer is signed in. Resolves false when push is unavailable on this build. */
export async function initPush(opts: {
  userId?: string | null;
  mobile?: string | null;
  onOpenUrl: (url: string) => void;
  /** a push received while the app is in the foreground — show it in-app (the tray stays silent) */
  onForeground?: (msg: PushMessage) => void;
}): Promise<boolean> {
  stopPush();
  try {
    const m = getMessaging();
    if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
      await PermissionsAndroid.request('android.permission.POST_NOTIFICATIONS' as any).catch(() => {});
    }
    await requestPermission(m).catch(() => {});
    const token = await getToken(m);
    if (token) await registerToken(token, opts.userId, opts.mobile);

    subscriptions.push(onTokenRefresh(m, t => registerToken(t, opts.userId, opts.mobile)));
    const open = (msg: PushMessage | null) => {
      const url = linkFrom(msg);
      if (url) opts.onOpenUrl(url);
    };
    getInitialNotification(m)
      .then(msg => msg && open(msg as PushMessage))
      .catch(() => {});
    subscriptions.push(onNotificationOpenedApp(m, msg => open(msg as PushMessage)));
    if (opts.onForeground) {
      const cb = opts.onForeground;
      subscriptions.push(onMessage(m, msg => cb(msg as PushMessage)));
    }
    return true;
  } catch (e: any) {
    if (__DEV__) console.log('[push] disabled:', e?.message || e);
    return false;
  }
}

export function stopPush() {
  subscriptions.forEach(u => u());
  subscriptions = [];
}

/** index.js — background/quit-state data messages need a registered handler. */
export function registerBackgroundHandler() {
  try {
    setBackgroundMessageHandler(getMessaging(), async () => {});
  } catch {
    /* no Firebase app on this build */
  }
}

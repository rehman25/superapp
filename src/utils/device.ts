// utils/device.ts — device_no / device_info / device_addr for the envelope.
//
// Reference (DeviceUuidFactory): device_no = UUID.nameUUIDFromBytes(ANDROID_ID) — i.e. a
// type-3 (MD5) UUID of the Android ID — cached in prefs. We derive the same value from
// react-native-device-info's unique id so a phone gets the same device_no in both apps.

import { Platform } from 'react-native';
import DeviceInfo from 'react-native-device-info';
import AsyncStorage from '@react-native-async-storage/async-storage';
import CryptoJS from 'crypto-js';
import type { DeviceInfo as EnvDeviceInfo } from '../api/types';

const DEVICE_NO_KEY = '@appo/device_no_v2'; // v2: derived from ANDROID_ID like the reference app
// DeviceUuidFactory.INVALID_ANDROID_ID — the well-known broken ANDROID_ID of some old devices; the
// reference app falls back to another id (we use a random UUID, IMEI is unreadable since Android 10).
const INVALID_ANDROID_ID = '9774d56d682e549c';

/** java.util.UUID.nameUUIDFromBytes(utf8) equivalent. */
export function uuidV3FromString(input: string): string {
  const md5 = CryptoJS.MD5(CryptoJS.enc.Utf8.parse(input)).toString(CryptoJS.enc.Hex);
  const b = md5.match(/.{2}/g)!.map(h => parseInt(h, 16));
  b[6] = (b[6] & 0x0f) | 0x30; // version 3
  b[8] = (b[8] & 0x3f) | 0x80; // IETF variant
  const hex = b.map(x => x.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function uuidV4(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

let cachedDeviceNo: string | null = null;

/** Stable per-device id (spec `device_no` / reference deviceUuidSem). */
export async function getDeviceNo(): Promise<string> {
  if (cachedDeviceNo) return cachedDeviceNo;
  let id = await AsyncStorage.getItem(DEVICE_NO_KEY);
  if (!id) {
    try {
      const androidId = await DeviceInfo.getUniqueId();
      id = androidId && androidId !== 'unknown' && androidId !== INVALID_ANDROID_ID ? uuidV3FromString(androidId) : uuidV4();
    } catch {
      id = uuidV4();
    }
    await AsyncStorage.setItem(DEVICE_NO_KEY, id);
  }
  cachedDeviceNo = id;
  return id;
}

/** device_info block — the reference app always sends "NA". */
export async function getEnvDeviceInfo(): Promise<EnvDeviceInfo> {
  // The reference app sends all "NA" on most request types, but fills the real values on its UMPS /
  // HCE calls (`AppoCodeFragment`, `AppoNfcFragment`, `PayWithQrBarCodeFragment`, `CardDetailActivity`):
  //   name "NA", manufacturer Build.MANUFACTURER, model Build.MODEL, version Build.VERSION.RELEASE,
  //   os "Android".
  // 2026-09-27 (user: "please includ deviceInfo", after SEM answered `CMS_Admin_Service.80 — The
  // customer id : … not found in Device Info` on mobile_app_change_device_id): we now send the real
  // values on every request type, in exactly that shape. `name` stays "NA" like the reference app —
  // the Android device name needs a runtime permission and the switch never reads it.
  try {
    const [manufacturer, model, version] = await Promise.all([
      DeviceInfo.getManufacturer(),
      Promise.resolve(DeviceInfo.getModel()),
      Promise.resolve(DeviceInfo.getSystemVersion()),
    ]);
    return {
      name: 'NA',
      manufacturer: manufacturer || 'NA',
      model: model || 'NA',
      version: version || 'NA',
      os: Platform.OS === 'ios' ? 'iOS' : 'Android',
    };
  } catch {
    return { name: 'NA', manufacturer: 'NA', model: 'NA', version: 'NA', os: 'NA' };
  }
}

/** device_addr (device IP, reference IPAddressUtil.getIPAddress). */
export async function getDeviceAddr(): Promise<string> {
  try {
    return (await DeviceInfo.getIpAddress()) || '0.0.0.0';
  } catch {
    return '0.0.0.0';
  }
}

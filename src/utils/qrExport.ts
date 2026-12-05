// utils/qrExport.ts — the customer portal's QR "Download" and "Print" buttons, on the phone.
//   Download: the QR as a 600×600 PNG on white (the QR components add an 8 % quiet zone, like the
//             portal's canvas export) → Downloads/AppO/<name>-qr.png — MediaStore on Android 10+,
//             the public Downloads folder (with the storage permission) on Android 8/9.
//   Print:    title + subtitle + QR through Android's print framework (the app's native QrPrint
//             module), which also offers "Save as PDF".

import { NativeModules, PermissionsAndroid, Platform, Share } from 'react-native';
import ReactNativeBlobUtil from 'react-native-blob-util';

/** what react-native-qrcode-svg hands to `getRef` */
export type QrRef = { toDataURL: (cb: (base64: string) => void, options?: object) => void } | null;

const EXPORT_PX = 600;

/** "Buy 1 Get 1 Coffee" → "buy-1-get-1-coffee" */
export function slug(name: string): string {
  return (name || 'qr').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'qr';
}

function png(ref: QrRef, px = EXPORT_PX): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!ref) {
      reject(new Error('The QR code is not ready yet.'));
      return;
    }
    ref.toDataURL(
      b64 => (b64 ? resolve(b64.replace(/^data:image\/png;base64,/, '')) : reject(new Error('Could not render the QR code.'))),
      { width: px, height: px },
    );
  });
}

/** Saves the QR as a PNG and returns where it went (for the confirmation toast). */
export async function downloadQr(ref: QrRef, title: string): Promise<string> {
  const b64 = await png(ref);
  const name = `${slug(title)}-qr.png`;
  const { fs, MediaCollection, android } = ReactNativeBlobUtil;
  const tmp = `${fs.dirs.CacheDir}/${name}`;
  await fs.writeFile(tmp, b64, 'base64');

  if (Platform.OS === 'ios') {
    // iOS has no Downloads folder: hand the PNG to the share sheet ("Save Image", Files, AirDrop …)
    await Share.share({ url: `file://${tmp}`, title });
    return 'the place you picked';
  }

  if (Platform.OS === 'android' && Number(Platform.Version) >= 29) {
    // the native side reads name / parentFolder / mimeType (the bundled typing says `path`)
    await MediaCollection.copyToMediaStore({ name, parentFolder: 'AppO', mimeType: 'image/png' } as any, 'Download', tmp);
    return `Downloads/AppO/${name}`;
  }

  const granted = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.WRITE_EXTERNAL_STORAGE);
  if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
    throw new Error('Allow storage access to save the QR code.');
  }
  const dest = `${fs.dirs.LegacyDownloadDir}/${name}`;
  await fs.cp(tmp, dest);
  await android.addCompleteDownload({ title: name, description: title, mime: 'image/png', path: dest, showNotification: true });
  return `Downloads/${name}`;
}

const esc = (s: string) =>
  s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);

/** Opens the system print dialog with the portal's print layout (title, subtitle, 300 px QR). */
export async function printQr(ref: QrRef, title: string, subtitle = ''): Promise<void> {
  const b64 = await png(ref);
  const html = `<html><head><meta charset="utf-8"><title>${esc(title)}</title></head>
<body style="font-family:'Segoe UI',Roboto,sans-serif;text-align:center;padding:26px;color:#1F2937;background:#fff">
  <h3 style="margin:0 0 4px">${esc(title)}</h3>
  ${subtitle ? `<p style="color:#6B7280;font-size:13px;margin:0 0 16px">${esc(subtitle)}</p>` : ''}
  <img src="data:image/png;base64,${b64}" width="300" height="300" />
</body></html>`;
  const mod = NativeModules.QrPrint;
  if (!mod?.print) throw new Error('Printing is not available on this device.');
  await mod.print(title || 'QR code', html);
}

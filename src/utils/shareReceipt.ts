// utils/shareReceipt.ts — share a receipt as the picture the customer sees on screen (Moe 2026-10-30: "change the
// receipt to the same receipt you see when you generate the transaction"; Share used to send one line of text).
// The native QrPrint.shareView draws the view into a PNG and opens the share sheet — the picture only, no caption
// (Moe 2026-10-30: "why are you adding the text under the receipt?"). The one-line text is used only when the
// picture cannot be made (no native module, view not laid out yet).

import { findNodeHandle, NativeModules, Share } from 'react-native';
import type { RefObject } from 'react';

export async function shareReceiptImage(ref: RefObject<any>, text: string, title = 'AppO receipt'): Promise<void> {
  const mod = NativeModules.QrPrint;
  const tag = ref.current ? findNodeHandle(ref.current) : null;
  if (mod?.shareView && tag != null) {
    try {
      await mod.shareView(tag, title, '');
      return;
    } catch {
      /* fall back to the text below */
    }
  }
  await Share.share({ message: text });
}

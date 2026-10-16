// utils/whatsapp.ts — AppO's WhatsApp service (the WhatsApp payment bot: "hi", "my cards", "pay",
// "add card"…). Opening the chat with "Hi" pre-typed makes the bot answer with its menu.

import { Linking } from 'react-native';
import { showAlert } from '../components/AppModal';

/** AppO's WhatsApp number, digits only (client, 2026-09-18) — used for the VAS WhatsApp box,
 *  WhatsApp Banking and Contact Support */
export const APPO_WHATSAPP = '50763859175';

export async function openAppoWhatsApp(text = 'Hi'): Promise<void> {
  const url = `https://wa.me/${APPO_WHATSAPP}?text=${encodeURIComponent(text)}`;
  try {
    await Linking.openURL(url);
  } catch {
    showAlert('WhatsApp', 'Could not open WhatsApp on this device.');
  }
}

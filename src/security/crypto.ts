// security/crypto.ts — cryptographic primitives for the AppoPay envelope.
//
// ⚠️ CALIBRATION REQUIRED: the spec fixes the ALGORITHMS (SHA512, AES for the
// checksum, 3DES for PIN block / key wrapping) but NOT the exact mode / IV /
// key-parsing. The defaults below (ECB, key parsed as hex, zero-pad) are the most
// common CMS choices and MUST be verified against the live gateway once the base
// URL + a real DMK/DEK are available. Everything is isolated here so only this file
// changes when calibrated.

import CryptoJS from 'crypto-js';

const Hex = CryptoJS.enc.Hex;
const Utf8 = CryptoJS.enc.Utf8;

/** SHA-512 of a UTF-8 string → lowercase hex (128 chars). */
export function sha512Hex(input: string): string {
  return CryptoJS.SHA512(input).toString(Hex);
}

/** XOR two equal-length hex strings → hex. */
export function xorHex(a: string, b: string): string {
  if (a.length !== b.length) throw new Error('xorHex: length mismatch');
  let out = '';
  for (let i = 0; i < a.length; i += 2) {
    const x = parseInt(a.substr(i, 2), 16) ^ parseInt(b.substr(i, 2), 16);
    out += x.toString(16).padStart(2, '0');
  }
  return out.toUpperCase();
}

/** AES-ECB encrypt a hex payload with a hex key → hex (used for the checksum). */
export function aesEncryptHex(dataHex: string, keyHex: string): string {
  const key = Hex.parse(keyHex);
  const data = Hex.parse(dataHex);
  const enc = CryptoJS.AES.encrypt(data, key, {
    mode: CryptoJS.mode.ECB,
    padding: CryptoJS.pad.NoPadding,
  });
  return enc.ciphertext.toString(Hex).toUpperCase();
}

/** 3DES-ECB encrypt a hex block with a hex key → hex. */
export function tripleDesEncryptHex(dataHex: string, keyHex: string): string {
  const enc = CryptoJS.TripleDES.encrypt(Hex.parse(dataHex), Hex.parse(keyHex), {
    mode: CryptoJS.mode.ECB,
    padding: CryptoJS.pad.NoPadding,
  });
  return enc.ciphertext.toString(Hex).toUpperCase();
}

/** 3DES-ECB decrypt a hex block with a hex key → hex. */
export function tripleDesDecryptHex(dataHex: string, keyHex: string): string {
  const dec = CryptoJS.TripleDES.decrypt(
    { ciphertext: Hex.parse(dataHex) } as any,
    Hex.parse(keyHex),
    { mode: CryptoJS.mode.ECB, padding: CryptoJS.pad.NoPadding },
  );
  return dec.toString(Hex).toUpperCase();
}

/** KCV = 3DES-encrypt 8 zero bytes with the key, take the first 3 bytes (6 hex). */
export function computeKcv(keyHex: string): string {
  return tripleDesEncryptHex('0000000000000000', keyHex).slice(0, 6);
}

/**
 * ANSI ISO-0 PIN block, 3DES-encrypted with the clear DEK.
 *  pinField = '0' + len + PIN + 'F'*pad  (16 hex)
 *  panField = '0000' + 12 rightmost PAN digits excluding the check digit
 *  clearBlock = pinField XOR panField ; return 3DES(clearBlock, dek)
 */
export function pinBlockIso0(pin: string, pan: string, clearDekHex: string): string {
  const digits = pin.replace(/\D/g, '');
  const pinField = ('0' + digits.length.toString(16) + digits).padEnd(16, 'F').toUpperCase();

  const cleanPan = pan.replace(/\D/g, '');
  const noCheck = cleanPan.slice(0, -1); // drop check digit
  const rightmost12 = noCheck.slice(-12).padStart(12, '0');
  const panField = ('0000' + rightmost12).toUpperCase();

  const clearBlock = xorHex(pinField, panField);
  return tripleDesEncryptHex(clearBlock, clearDekHex);
}

export const _utf8 = Utf8; // exported for tests

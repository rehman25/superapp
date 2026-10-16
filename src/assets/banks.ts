// assets/banks.ts — the partner banks' own marks, keyed by the institution code that
// GET /api/v1/institutions/{country} returns (bcp, interbank, bbva_pe, scotiabank,
// pichincha, ligope, alfin). Shown next to the bank's name when opening an account, the
// way every bank picker does it; an institution with no logo here falls back to the
// generic bank glyph.

import type { ImageSourcePropType } from 'react-native';

export const bankLogos: Record<string, ImageSourcePropType> = {
  bcp: require('./images/banks/bcp.png'),
  interbank: require('./images/banks/interbank.png'),
  bbva_pe: require('./images/banks/bbva_pe.png'),
  scotiabank: require('./images/banks/scotiabank.png'),
  pichincha: require('./images/banks/pichincha.png'),
  ligope: require('./images/banks/ligope.png'),
  alfin: require('./images/banks/alfin.png'),
};

export function bankLogo(code?: string): ImageSourcePropType | undefined {
  if (!code) return undefined;
  return bankLogos[code] ?? bankLogos[code.toLowerCase()];
}

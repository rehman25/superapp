// components/Icon.tsx — lightweight stroke icon set (24x24) via react-native-svg.
// One consistent 1.8px stroke style so tiles read as one system.

import React from 'react';
import Svg, { G, Path, Circle, Rect } from 'react-native-svg';

export type IconName =
  | 'card' | 'wallet' | 'balance' | 'statement' | 'addCard' | 'star' | 'lock'
  | 'sliders' | 'qr' | 'scan' | 'send' | 'topup' | 'recharge' | 'bill'
  | 'pin' | 'location' | 'key' | 'shield' | 'history' | 'chart' | 'gift' | 'cart' | 'plane'
  | 'user' | 'device' | 'globe' | 'doc' | 'logout' | 'bell' | 'chevron' | 'receive'
  | 'home' | 'grid' | 'search' | 'plus' | 'tag' | 'shirt' | 'hotel' | 'train' | 'bus'
  | 'car' | 'film' | 'ticket' | 'gamepad' | 'heart' | 'bolt' | 'flame' | 'drop' | 'back'
  | 'sparkle' | 'headphones' | 'watch' | 'shoe' | 'bag'
  // signup / KYC (Figma frames 20–34)
  | 'sun' | 'surface' | 'eye' | 'eyeOff' | 'glasses' | 'face' | 'passport' | 'idCard'
  | 'license' | 'check' | 'close' | 'chevronDown' | 'rotate' | 'calendar' | 'camera' | 'phone'
  // login (Figma frames 6–7)
  | 'fingerprint' | 'alert'
  // home services grid
  | 'food' | 'basket' | 'crown' | 'bank' | 'taxi' | 'coins'
  // solid glyphs for the reference Home (wallet actions + services)
  | 'sendFill' | 'qrFill' | 'billFill' | 'transferFill' | 'dotsFill' | 'bagFill' | 'planeFill'
  | 'foodFill' | 'taxiFill' | 'topupFill' | 'basketFill' | 'heartFill' | 'ticketFill'
  | 'shieldFill' | 'chartFill' | 'bankFill' | 'cartFill' | 'plusBold' | 'starFill' | 'cardFill' | 'homeFill' | 'bellFill'
  | 'scanFill' | 'walletFill' | 'historyFill' | 'chatFill' | 'cardsFill' | 'minusBold'
  | 'piggyFill' | 'cashFill' | 'receiptFill' | 'briefcaseFill'
  | 'hotelFill' | 'trainFill' | 'busFill' | 'filmFill' | 'gamepadFill'
  | 'boltFill' | 'flameFill' | 'dropFill'
  | 'coinsFill' | 'tagFill' | 'couponFill' | 'giftFill'
  | 'download' | 'print' | 'trash' | 'pause' | 'play'
  | 'myQrFill' | 'pharmacyFill' | 'fuelFill' | 'userFill'
  // Home services (2026-10-20): eSIM, remittance, airport lounge
  | 'simFill' | 'remitFill' | 'loungeFill'
  // Pay → Link Card (2026-11-01)
  | 'linkFill'
  // Home travel services (2026-11-01)
  | 'carFill' | 'suitcaseFill' | 'shipFill' | 'shuttleFill' | 'passportFill'
  // marketplace
  | 'truck' | 'clock' | 'minus' | 'handCash' | 'messenger' | 'storeFront'
  // AppO Social (Instagram-style mini app)
  | 'comment' | 'paperPlane' | 'bookmark' | 'bookmarkFill' | 'reels' | 'reelsFill' | 'dots' | 'gallery' | 'searchBold' | 'plusSquare'
  // brand mark — painted in WhatsApp's own colours, `color` is ignored
  | 'whatsappBrand';

interface Props {
  name: IconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
}

export default function Icon({ name, size = 24, color = '#0062FF', strokeWidth = 1.8 }: Props) {
  const common = { stroke: color, strokeWidth, fill: 'none', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  const P = (d: string) => <Path d={d} {...common} />;

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {(() => {
        switch (name) {
          case 'card':
            return <>{<Rect x={3} y={5} width={18} height={14} rx={2.5} {...common} />}{P('M3 9h18')}</>;
          case 'wallet':
            return <>{<Rect x={3} y={6} width={18} height={13} rx={2.5} {...common} />}{P('M3 10h13a2 2 0 012 2v0a2 2 0 01-2 2H3')}{<Circle cx={16.5} cy={12} r={1} fill={color} />}</>;
          case 'balance':
            return <>{<Circle cx={12} cy={12} r={9} {...common} />}{P('M12 7v10M9.5 9.2c0-1 1.1-1.6 2.5-1.6s2.5.7 2.5 1.7-1 1.5-2.5 1.7-2.5.7-2.5 1.7 1.1 1.6 2.5 1.6 2.5-.6 2.5-1.6')}</>;
          case 'statement':
            return <>{<Rect x={5} y={3} width={14} height={18} rx={2} {...common} />}{P('M8 8h8M8 12h8M8 16h5')}</>;
          case 'addCard':
            return <>{<Rect x={3} y={5} width={18} height={14} rx={2.5} {...common} />}{P('M3 9h11M17.5 12v6M14.5 15h6')}</>;
          case 'star':
            return P('M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 17l-5.2 2.6 1-5.8L3.5 9.7l5.9-.9z');
          case 'lock':
            return <>{<Rect x={5} y={10} width={14} height={10} rx={2} {...common} />}{P('M8 10V8a4 4 0 018 0v2')}</>;
          case 'sliders':
            return P('M4 7h10M18 7h2M4 12h2M10 12h10M4 17h7M15 17h5M14 5v4M6 10v4M11 15v4');
          case 'qr':
            return <>{<Rect x={4} y={4} width={6} height={6} rx={1} {...common} />}{<Rect x={4} y={14} width={6} height={6} rx={1} {...common} />}{<Rect x={14} y={4} width={6} height={6} rx={1} {...common} />}{P('M14 14h3v3M20 14v6M14 20h3')}</>;
          case 'scan':
            return P('M4 8V6a2 2 0 012-2h2M16 4h2a2 2 0 012 2v2M20 16v2a2 2 0 01-2 2h-2M8 20H6a2 2 0 01-2-2v-2M4 12h16');
          case 'send':
            return P('M21 4L3 11l6 2 2 6z M21 4l-10 9');
          case 'receive':
            return P('M4 4l7 18 2-6 6-2z M4 4l9 10');
          case 'topup':
            return <>{<Circle cx={12} cy={12} r={9} {...common} />}{P('M12 8v8M8 12h8')}</>;
          case 'recharge':
            return <>{<Rect x={7} y={2} width={10} height={20} rx={2.5} {...common} />}{P('M11 6h2')}</>;
          case 'bill':
            return <>{P('M6 3h12v18l-3-2-3 2-3-2-3 2z')}{P('M9 8h6M9 12h6')}</>;
          case 'pin':
          case 'key':
            return <>{<Circle cx={8} cy={12} r={4} {...common} />}{P('M11 12h9M17 12v3M20 12v2')}</>;
          case 'location':
            return <>{P('M12 21s-7-6.2-7-11.5A7 7 0 0112 2.5a7 7 0 017 7C19 14.8 12 21 12 21z')}{<Circle cx={12} cy={9.5} r={2.6} {...common} />}</>;
          case 'shield':
            return P('M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z M9 12l2 2 4-4');
          case 'history':
            return <>{<Circle cx={12} cy={12} r={9} {...common} />}{P('M12 7v5l3 2')}</>;
          case 'chart':
            return P('M4 20V4M4 20h16M8 16v-4M12 16V8M16 16v-6');
          case 'gift':
            return <>{<Rect x={4} y={9} width={16} height={11} rx={1.5} {...common} />}{P('M4 13h16M12 9v11M12 9c-1-3-5-3-5-.5 0 .5 5 .5 5 .5zM12 9c1-3 5-3 5-.5 0 .5-5 .5-5 .5z')}</>;
          case 'cart':
            return <>{P('M4 5h2l2 11h9l2-8H7')}{<Circle cx={9} cy={20} r={1.3} fill={color} />}{<Circle cx={17} cy={20} r={1.3} fill={color} />}</>;
          case 'plane':
            return P('M10 21l2-6 7 4V16l-5-4 1-7-3 1-1 5-5 2 1 3z');
          case 'user':
            return <>{<Circle cx={12} cy={8} r={4} {...common} />}{P('M4 20c0-4 4-6 8-6s8 2 8 6')}</>;
          case 'device':
            return <>{<Rect x={7} y={3} width={10} height={18} rx={2.5} {...common} />}{P('M11 18h2')}</>;
          case 'globe':
            return <>{<Circle cx={12} cy={12} r={9} {...common} />}{P('M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18')}</>;
          case 'doc':
            return <>{P('M6 3h8l4 4v14H6z')}{P('M14 3v4h4M9 12h6M9 16h6')}</>;
          case 'logout':
            return P('M15 5H6a2 2 0 00-2 2v10a2 2 0 002 2h9M14 12H9m9 0l-3-3m3 3l-3 3');
          case 'bell':
            return P('M6 9a6 6 0 1112 0c0 5 2 6 2 6H4s2-1 2-6M10 20a2 2 0 004 0');
          case 'chevron':
            return P('M9 6l6 6-6 6');
          case 'home':
            return P('M4 11l8-6 8 6M6 10v9h4v-5h4v5h4v-9');
          case 'search':
            return <>{<Circle cx={11} cy={11} r={6.5} {...common} />}{P('M16 16l4.5 4.5')}</>;
          case 'plus':
            return P('M12 5v14M5 12h14');
          case 'back':
            return <>{P('M19 12H5.5')}{P('M11.5 5.5L5 12l6.5 6.5')}</>;
          case 'tag':
            return <>{P('M3 12V4h8l9 9-8 8z')}{<Circle cx={7.5} cy={8.5} r={1.3} fill={color} />}</>;
          case 'shirt':
            return P('M8 4l4 2 4-2 5 3-2 4-3-1v10H8V10l-3 1-2-4z');
          case 'hotel':
            return <>{P('M3 20V8h10v12M13 12h8v8M3 20h18')}{P('M6 11h2M6 14h2M6 17h2M16 15h2')}</>;
          case 'train':
            return <>{<Rect x={5} y={3} width={14} height={14} rx={3} {...common} />}{P('M5 10h14M8 21l2-4M16 21l-2-4')}{<Circle cx={9} cy={14} r={1} fill={color} />}{<Circle cx={15} cy={14} r={1} fill={color} />}</>;
          case 'bus':
            return <>{<Rect x={4} y={4} width={16} height={14} rx={3} {...common} />}{P('M4 11h16M7 21v-3M17 21v-3')}{<Circle cx={8} cy={15} r={1} fill={color} />}{<Circle cx={16} cy={15} r={1} fill={color} />}</>;
          case 'car':
            return <>{P('M5 13l2-5h10l2 5v5H5zM3 13h18')}{<Circle cx={8} cy={16} r={1.2} fill={color} />}{<Circle cx={16} cy={16} r={1.2} fill={color} />}</>;
          case 'film':
            return <>{<Rect x={3} y={5} width={18} height={14} rx={2} {...common} />}{P('M7 5v14M17 5v14M3 10h4M3 14h4M17 10h4M17 14h4')}</>;
          case 'ticket':
            return P('M4 8a2 2 0 002-2h12a2 2 0 002 2v2a2 2 0 000 4v2a2 2 0 00-2 2H6a2 2 0 00-2-2v-2a2 2 0 000-4zM10 6v12');
          case 'gamepad':
            return <>{P('M7 8h10a4 4 0 014 4v1a4 4 0 01-7 2.6L12 14l-2 1.6A4 4 0 013 13v-1a4 4 0 014-4z')}{P('M8 11v2M7 12h2')}{<Circle cx={16} cy={11.5} r={0.9} fill={color} />}{<Circle cx={18} cy={13} r={0.9} fill={color} />}</>;
          case 'heart':
            return P('M12 20s-7-4.4-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.6-7 10-7 10z');
          case 'bolt':
            return P('M13 3L5 13h6l-1 8 8-10h-6z');
          case 'flame':
            return P('M12 3c1 3 4 4 4 8a4 4 0 01-8 0c0-1 .4-2 1-3 0 1.5 1 2 1 2s0-3 2-7z');
          case 'drop':
            return P('M12 3s6 6.5 6 11a6 6 0 01-12 0c0-4.5 6-11 6-11z');
          case 'sparkle':
            return P('M12 3l2 5 5 2-5 2-2 5-2-5-5-2 5-2zM19 15l1 2 2 1-2 1-1 2-1-2-2-1 2-1z');
          case 'headphones':
            return <>{P('M4 14v-2a8 8 0 0116 0v2')}{<Rect x={4} y={14} width={4} height={6} rx={1.5} {...common} />}{<Rect x={16} y={14} width={4} height={6} rx={1.5} {...common} />}</>;
          case 'watch':
            return <>{<Rect x={7} y={7} width={10} height={10} rx={3} {...common} />}{P('M9 7l1-4h4l1 4M9 17l1 4h4l1-4M12 10v2l1.5 1')}</>;
          case 'shoe':
            return P('M3 16l3-6 3 2 3-2 2 3 6 2v3H3zM3 19h18');
          case 'bag':
            return <>{P('M5 8h14l-1 12H6z')}{P('M9 8V6a3 3 0 016 0v2')}</>;
          case 'grid':
            return <>{<Rect x={4} y={4} width={7} height={7} rx={1.5} {...common} />}{<Rect x={13} y={4} width={7} height={7} rx={1.5} {...common} />}{<Rect x={4} y={13} width={7} height={7} rx={1.5} {...common} />}{<Rect x={13} y={13} width={7} height={7} rx={1.5} {...common} />}</>;
          // ---- signup / KYC ----
          case 'sun':
            return <>{<Circle cx={12} cy={12} r={4} {...common} />}{P('M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4')}</>;
          case 'surface':
            return <>{P('M12 4l8 4.5-8 4.5-8-4.5z')}{P('M4 13l8 4.5 8-4.5')}{P('M4 17l8 4.5 8-4.5')}</>;
          case 'eye':
            return <>{P('M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12s-3.5 6.5-9.5 6.5S2.5 12 2.5 12z')}{<Circle cx={12} cy={12} r={3} {...common} />}</>;
          case 'eyeOff':
            return <>{P('M3 3l18 18')}{P('M10.6 6.2A10 10 0 0112 6c6 0 9.5 6 9.5 6a17 17 0 01-3.2 3.8M6.6 6.6A16 16 0 002.5 12s3.5 6.5 9.5 6.5c1.6 0 3-.4 4.2-1')}{P('M9.9 9.9a3 3 0 004.2 4.2')}</>;
          case 'glasses':
            return <>{<Circle cx={7} cy={14.5} r={3.2} {...common} />}{<Circle cx={17} cy={14.5} r={3.2} {...common} />}{P('M10.2 14h3.6M3.8 13.5L6 7.5h1.5M20.2 13.5L18 7.5h-1.5')}</>;
          case 'face':
            return <>{P('M4 8V6a2 2 0 012-2h2M16 4h2a2 2 0 012 2v2M20 16v2a2 2 0 01-2 2h-2M8 20H6a2 2 0 01-2-2v-2')}{<Circle cx={12} cy={11} r={3.2} {...common} />}{P('M7.5 18c1-2.3 2.7-3.3 4.5-3.3s3.5 1 4.5 3.3')}</>;
          case 'passport':
            return <>{<Rect x={5} y={3} width={14} height={18} rx={2} {...common} />}{<Circle cx={12} cy={10} r={2.8} {...common} />}{P('M8.5 16.5h7')}</>;
          case 'idCard':
            return <>{<Rect x={3} y={5} width={18} height={14} rx={2.5} {...common} />}{<Circle cx={8.5} cy={10.5} r={2} {...common} />}{P('M5.5 15.5c.6-1.4 1.7-2 3-2s2.4.6 3 2M14 10h4M14 13.5h4')}</>;
          case 'license':
            return <>{<Rect x={3} y={5} width={18} height={14} rx={2.5} {...common} />}{P('M7 9.5h5M7 12.5h4M7 15.5h6')}{<Circle cx={16.5} cy={12} r={2.5} {...common} />}{P('M14 12h5M16.5 9.5v5')}</>;
          case 'check':
            return P('M5 12.5l4.5 4.5L19 7');
          case 'close':
            return P('M6 6l12 12M18 6L6 18');
          case 'chevronDown':
            return P('M6 9l6 6 6-6');
          case 'rotate':
            return <>{P('M4 12a8 8 0 0113.7-5.7M20 12a8 8 0 01-13.7 5.7')}{P('M18 3v4h-4M6 21v-4h4')}</>;
          case 'calendar':
            return <>{<Rect x={3} y={5} width={18} height={16} rx={2} {...common} />}{P('M3 10h18M8 3v4M16 3v4')}</>;
          case 'camera':
            return <>{P('M4 8h3l1.5-2.5h7L17 8h3a1 1 0 011 1v9a1 1 0 01-1 1H4a1 1 0 01-1-1V9a1 1 0 011-1z')}{<Circle cx={12} cy={13} r={3} {...common} />}</>;
          case 'phone':
            return <>{<Rect x={7} y={2} width={10} height={20} rx={2} {...common} />}{P('M11 18h2')}</>;
          case 'fingerprint':
            return <>{P('M4.2 9.2a8.6 8.6 0 0115.6 0')}{P('M6.6 11.6a5.6 5.6 0 0110.8 0v2.2')}{P('M9.4 11.9a2.7 2.7 0 015.3.6v4.7')}{P('M12 12.4v6.1')}{P('M6.5 14.6c.1 2-.2 3.6-1 5')}{P('M17.4 16.6c-.2 1.5-.6 2.7-1.2 3.8')}{P('M9.3 16.7c0 1.7-.3 3-.9 4.1')}</>;
          case 'alert':
            return <>{<Circle cx={12} cy={12} r={9} {...common} />}{P('M12 7.6v5')}{<Circle cx={12} cy={16.2} r={0.9} fill={color} stroke="none" />}</>;

          case 'food':
            return P('M6 3v7a2 2 0 002 2v9M6 3v4M10 3v4M8 3v7M17 3c-1.7 0-3 2.2-3 5v3h3v10M17 3v18');
          case 'basket':
            return <>{P('M3 10h18l-1.6 9a2 2 0 01-2 1.7H7.6a2 2 0 01-2-1.7z')}{P('M8 10l3-6M16 10l-3-6M9.5 14v3M14.5 14v3')}</>;
          case 'crown':
            return <>{P('M4 17l-1-10 5 4 4-6 4 6 5-4-1 10z')}{P('M4 20h16')}</>;
          case 'bank':
            return <>{P('M3 9l9-5 9 5H3zM5 9v8M9.5 9v8M14.5 9v8M19 9v8M3 20h18M3 17h18')}</>;
          case 'taxi':
            return <>{P('M5 16l1.5-5.5A2 2 0 018.4 9h7.2a2 2 0 011.9 1.5L19 16M4 16h16v3H4zM9 6h6v3H9z')}{<Circle cx={7.5} cy={16} r={1.2} fill={color} />}{<Circle cx={16.5} cy={16} r={1.2} fill={color} />}</>;
          case 'coins':
            return <>{<Circle cx={9} cy={9} r={5.5} {...common} />}{P('M14.2 7.4A5.5 5.5 0 1110.6 14.7')}{P('M9 6.5v5M7.3 8h2.4a1 1 0 010 2H7.3')}</>;

          /* ---- solid glyphs (fill, no stroke) ---- */
          case 'sendFill':
            return <Path d="M2.01 21 23 12 2.01 3 2 10l15 2-15 2z" fill={color} />;
          case 'qrFill':
            return <Path d="M3 11h8V3H3v8zm2-6h4v4H5V5zM3 21h8v-8H3v8zm2-6h4v4H5v-4zM13 3v8h8V3h-8zm6 6h-4V5h4v4zM19 19h2v2h-2zM13 13h2v2h-2zM15 15h2v2h-2zM13 17h2v2h-2zM15 19h2v2h-2zM17 17h2v2h-2zM17 13h2v2h-2zM19 15h2v2h-2z" fill={color} />;
          case 'billFill':
            return <Path d="M14 2H6c-1.1 0-1.99.9-1.99 2L4 20c0 1.1.89 2 1.99 2H18c1.1 0 2-.9 2-2V8l-6-6zm2 16H8v-2h8v2zm0-4H8v-2h8v2zm-3-5V3.5L18.5 9H13z" fill={color} />;
          case 'transferFill':
            return <Path d="M6.99 11 3 15l3.99 4v-3H14v-2H6.99v-3zM21 9l-3.99-4v3H10v2h7.01v3L21 9z" fill={color} />;
          case 'dotsFill':
            return <Path d="M6 10c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm12 0c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm-6 0c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z" fill={color} />;
          case 'bagFill':
            return <Path d="M18 6h-2c0-2.21-1.79-4-4-4S8 3.79 8 6H6c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2zm-6-2c1.1 0 2 .9 2 2h-4c0-1.1.9-2 2-2zm0 10c-2.76 0-5-2.24-5-5h2c0 1.66 1.34 3 3 3s3-1.34 3-3h2c0 2.76-2.24 5-5 5z" fill={color} />;
          case 'planeFill':
            return <G rotation="45" origin="12, 12"><Path d="M21 16v-2l-8-5V3.5c0-.83-.67-1.5-1.5-1.5S10 2.67 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z" fill={color} /></G>;
          case 'foodFill':
            return <Path d="M11 9H9V2H7v7H5V2H3v7c0 2.12 1.66 3.84 3.75 3.97V22h2.5v-9.03C11.34 12.84 13 11.12 13 9V2h-2v7zm5-3v8h2.5v8H21V2c-2.76 0-5 2.24-5 4z" fill={color} />;
          case 'taxiFill':
            return <Path d="M18.92 6.01C18.72 5.42 18.16 5 17.5 5H15V3H9v2H6.5c-.66 0-1.21.42-1.42 1.01L3 12v8c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1h12v1c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-8l-2.08-5.99zM6.5 16c-.83 0-1.5-.67-1.5-1.5S5.67 13 6.5 13s1.5.67 1.5 1.5S7.33 16 6.5 16zm11 0c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zM5 11l1.5-4.5h11L19 11H5z" fill={color} />;
          case 'topupFill':
            return <Path fillRule="evenodd" d="M7.5 1.5h9A2.5 2.5 0 0119 4v16a2.5 2.5 0 01-2.5 2.5h-9A2.5 2.5 0 015 20V4a2.5 2.5 0 012.5-2.5zM7.6 5v13h8.8V5zm3.5 3.2h1.8v2.2h2.2v1.8h-2.2v2.2h-1.8v-2.2H8.9v-1.8h2.2z" fill={color} />;
          case 'basketFill':
            return <Path d="M22 9h-4.79l-4.38-6.56c-.19-.28-.51-.42-.83-.42s-.64.14-.83.43L6.79 9H2c-.55 0-1 .45-1 1 0 .09.01.18.04.27l2.54 9.27c.23.84 1 1.46 1.92 1.46h13c.92 0 1.69-.62 1.93-1.46l2.54-9.27L23 10c0-.55-.45-1-1-1zM12 4.8L14.8 9H9.2L12 4.8zM12 17c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2z" fill={color} />;
          case 'heartFill':
            return <Path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" fill={color} />;
          case 'ticketFill':
            return <G rotation="-20" origin="12, 12"><Path d="M22 10V6c0-1.11-.9-2-2-2H4c-1.1 0-1.99.89-1.99 2v4c1.1 0 1.99.9 1.99 2s-.89 2-2 2v4c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2v-4c-1.1 0-2-.9-2-2s.9-2 2-2zm-9 7.5h-2v-2h2v2zm0-4.5h-2v-2h2v2zm0-4.5h-2v-2h2v2z" fill={color} /></G>;
          case 'shieldFill':
            return <Path fillRule="evenodd" d="M12 2L4 5v6.09c0 5.05 3.41 9.76 8 10.91 4.59-1.15 8-5.86 8-10.91V5l-8-3zm-1.5 5.5h3V10H16v3h-2.5v2.5h-3V13H8v-3h2.5V7.5z" fill={color} />;
          case 'chartFill':
            return <Path d="M4 11h3.2v9H4zm5.4-4h3.2v13H9.4zm5.4 6h3.2v7h-3.2zM15.2 3.5l4.3 0 0 4.3-1.5 0 0-1.8-4.1 4.1-1.1-1.1 4.1-4.1-1.7 0z" fill={color} />;
          case 'bankFill':
            return <Path d="M12 2l9.5 5v2h-19V7zM4 10.5h2.4V18H4zm4.6 0H11V18H8.6zm4.4 0h2.4V18H13zm4.6 0H20V18h-2.4zM2.5 19.5h19V22h-19z" fill={color} />;
          case 'cartFill':
            return <Path fillRule="evenodd" d="M2 3h3.2l.7 3H21l-2.2 8.4H8.1L8.6 16H19v1.8H7.1L4.5 4.8H2zm7 16a1.6 1.6 0 110 3.2 1.6 1.6 0 010-3.2zm8 0a1.6 1.6 0 110 3.2 1.6 1.6 0 010-3.2z" fill={color} />;
          case 'starFill':
            return <Path d="M12 2.6l2.9 6.1 6.7.8-4.9 4.6 1.3 6.6L12 17.4l-6 3.3 1.3-6.6-4.9-4.6 6.7-.8z" fill={color} />;
          case 'carFill':
            return <Path d="M18.92 6.01C18.72 5.42 18.16 5 17.5 5h-11c-.66 0-1.21.42-1.42 1.01L3 12v8c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1h12v1c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-8l-2.08-5.99zM6.5 16c-.83 0-1.5-.67-1.5-1.5S5.67 13 6.5 13s1.5.67 1.5 1.5S7.33 16 6.5 16zm11 0c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zM5 11l1.5-4.5h11L19 11H5z" fill={color} />;
          case 'suitcaseFill':
            return <Path d="M20 6h-3V4c0-1.11-.89-2-2-2H9c-1.11 0-2 .89-2 2v2H4c-1.11 0-2 .89-2 2v11c0 1.11.89 2 2 2h16c1.11 0 2-.89 2-2V8c0-1.11-.89-2-2-2zM9 4h6v2H9V4zm11 15H4v-2h16v2zm0-5H4V8h3v2h2V8h6v2h2V8h3v6z" fill={color} />;
          case 'shipFill':
            return <Path d="M20 21c-1.39 0-2.78-.47-4-1.32-2.44 1.71-5.56 1.71-8 0C6.78 20.53 5.39 21 4 21H2v2h2c1.38 0 2.74-.35 4-.99 2.52 1.29 5.48 1.29 8 0 1.26.65 2.62.99 4 .99h2v-2h-2zM3.95 19H4c1.6 0 3.02-.88 4-2 .98 1.12 2.4 2 4 2s3.02-.88 4-2c.98 1.12 2.4 2 4 2h.05l1.89-6.68c.08-.26.06-.54-.06-.78s-.34-.42-.6-.5L20 10.62V6c0-1.1-.9-2-2-2h-3V1H9v3H6c-1.1 0-2 .9-2 2v4.62l-1.29.42c-.26.08-.48.26-.6.5s-.15.52-.06.78L3.95 19zM6 6h12v3.97L12 8 6 9.97V6z" fill={color} />;
          case 'shuttleFill':
            return <Path d="M17 5H3c-1.1 0-2 .89-2 2v9h2c0 1.65 1.34 3 3 3s3-1.35 3-3h5.5c0 1.65 1.34 3 3 3s3-1.35 3-3H23v-5l-6-6zM3 11V7h4v4H3zm3 6.5c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zM13 11H9V7h4v4zm4.5 6.5c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zM15 11V7h1l4 4h-5z" fill={color} />;
          case 'passportFill':
            return <><Path fillRule="evenodd" d="M6.5 2H17a2 2 0 012 2v16a2 2 0 01-2 2H6.5A1.5 1.5 0 015 20.5v-17A1.5 1.5 0 016.5 2zM12 5.6a4 4 0 100 8 4 4 0 000-8zM8.5 16.6v1.8h7v-1.8z" fill={color} /><Path d="M12 7.4a2.2 2.2 0 110 4.4 2.2 2.2 0 010-4.4z" fill={color} /></>;
          case 'linkFill':
            return <G rotation="-45" origin="12, 12"><Path d="M3.9 12c0-1.71 1.39-3.1 3.1-3.1h4V7H7c-2.76 0-5 2.24-5 5s2.24 5 5 5h4v-1.9H7c-1.71 0-3.1-1.39-3.1-3.1zM8 13h8v-2H8v2zm9-6h-4v1.9h4c1.71 0 3.1 1.39 3.1 3.1s-1.39 3.1-3.1 3.1h-4V17h4c2.76 0 5-2.24 5-5s-2.24-5-5-5z" fill={color} /></G>;
          case 'cardFill':
            return <Path fillRule="evenodd" d="M4 4.5h16A2.5 2.5 0 0122.5 7v1.5h-21V7A2.5 2.5 0 014 4.5zm-2.5 6h21V17a2.5 2.5 0 01-2.5 2.5H4A2.5 2.5 0 011.5 17zM4 14h5v1.8H4z" fill={color} />;
          case 'bellFill':
            return <Path d="M12 22.2a2.3 2.3 0 002.3-2.3H9.7a2.3 2.3 0 002.3 2.3zm6.2-6.6V11c0-3.3-1.8-6.1-4.9-6.8v-.7a1.3 1.3 0 00-2.6 0v.7C7.6 4.9 5.8 7.7 5.8 11v4.6l-1.9 1.9v1h16.2v-1z" fill={color} />;
          case 'scanFill':
            return <Path fillRule="evenodd" d="M2.4 2.4h6.8v2.3H4.7v4.5H2.4zm12.4 0h6.8v6.8h-2.3V4.7h-4.5zM2.4 14.8h2.3v4.5h4.5v2.3H2.4zm16.9 0h2.3v6.8h-6.8v-2.3h4.5zM7 7h3.6v3.6H7zm1.4 1.4v.8h.8v-.8zm5 -1.4h3.6v3.6h-3.6zm1.4 1.4v.8h.8v-.8zM7 13.4h3.6V17H7zm1.4 1.4v.8h.8v-.8zm5-1.4h1.5v1.5h-1.5zm2.1 0H17v1.5h-1.5zm-2.1 2.1h1.5V17h-1.5zm2.1 0H17V17h-1.5z" fill={color} />;
          case 'hotelFill':
            return <Path fillRule="evenodd" d="M2.4 5.8h2.4v6.6h6.4V9.1h6.4a3.9 3.9 0 013.9 3.9v6.1h-2.4v-2.5H4.8v2.5H2.4zm3.6 4.2a2.1 2.1 0 104.2 0 2.1 2.1 0 00-4.2 0z" fill={color} />;
          case 'trainFill':
            return <Path fillRule="evenodd" d="M12 2.3c-4.3 0-7.8.5-7.8 4.3v7.5a3.5 3.5 0 003.5 3.5l-1.7 1.7v.5h12v-.5l-1.7-1.7a3.5 3.5 0 003.5-3.5V6.6c0-3.8-3.5-4.3-7.8-4.3zM6.6 6.2h10.8v4.5H6.6zm2 8.9a1.55 1.55 0 110-3.1 1.55 1.55 0 010 3.1zm6.8 0a1.55 1.55 0 110-3.1 1.55 1.55 0 010 3.1z" fill={color} />;
          case 'busFill':
            return <Path fillRule="evenodd" d="M12 2.3c-5.4 0-7.8.7-7.8 2.4v9.5a2.7 2.7 0 001.4 2.4v1.9a1 1 0 001 1h1.3a1 1 0 001-1v-1.2h6.2v1.2a1 1 0 001 1h1.3a1 1 0 001-1v-1.9a2.7 2.7 0 001.4-2.4V4.7c0-1.7-2.4-2.4-7.8-2.4zM6.4 6.3h11.2v4.6H6.4zm1.5 7.8a1.45 1.45 0 110-2.9 1.45 1.45 0 010 2.9zm8.2 0a1.45 1.45 0 110-2.9 1.45 1.45 0 010 2.9z" fill={color} />;
          case 'filmFill':
            return <Path fillRule="evenodd" d="M2.6 9h18.8v9.4a2.3 2.3 0 01-2.3 2.3H4.9a2.3 2.3 0 01-2.3-2.3zM4.2 3.2l3.6 1-1.5 3.3-3.6-1zm5.4 1.5l3.6 1-1.5 3.3-3.6-1zm5.4 1.5l3.6 1-1.5 3.3-3.6-1z" fill={color} />;
          case 'gamepadFill':
            return <Path fillRule="evenodd" d="M7.6 6.6h8.8a5.5 5.5 0 015.4 6.5l-.7 3.6a2.9 2.9 0 01-5.1 1.2l-1.4-1.8H9.4L8 17.9a2.9 2.9 0 01-5.1-1.2l-.7-3.6a5.5 5.5 0 015.4-6.5zm-.7 3.2v1.6H5.3v1.7h1.6v1.6h1.7v-1.6h1.6v-1.7H8.6V9.8zm8.6.6a1.25 1.25 0 100 2.5 1.25 1.25 0 000-2.5zm2.3 2.7a1.25 1.25 0 100 2.5 1.25 1.25 0 000-2.5z" fill={color} />;
          case 'boltFill':
            return <Path d="M13.6 2 5.1 13.6h5.3L9.7 22l8.9-12h-5.6z" fill={color} />;
          case 'flameFill':
            return <Path fillRule="evenodd" d="M12.7 2.1c.7 2.7-.8 4.3-2.3 5.8-1.6 1.6-3.4 3.4-3.4 6.4a6.9 6.9 0 007 6.7 6.5 6.5 0 004.7-6.3c0-3.7-2.1-6.2-3.9-7.8.2 1.6-.6 2.9-1.7 3.3.5-2.7-.3-5.7-2.4-8.1zm-.3 11.1c.9.9 1.3 1.8 1.3 2.7a2.25 2.25 0 01-4.5.1c0-1 .5-1.9 1.4-2.6.3.5.8.9 1.4.8.2-.3.3-.6.4-1z" fill={color} />;
          case 'dropFill':
            return <Path d="M12 2.5c3.5 4.1 6.7 7.5 6.7 11.3A6.7 6.7 0 0112 20.5a6.7 6.7 0 01-6.7-6.7C5.3 10 8.5 6.6 12 2.5z" fill={color} />;
          case 'userFill':
            return <>{<Circle cx={12} cy={7.8} r={4.3} fill={color} />}{<Path d="M3.6 20.6c0-4.4 3.8-7.1 8.4-7.1s8.4 2.7 8.4 7.1a1 1 0 01-1 1H4.6a1 1 0 01-1-1z" fill={color} />}</>;
          case 'myQrFill':
            return <>{<Path fillRule="evenodd" d="M3 3h8v8H3zm2 2v4h4V5zm1 1h2v2H6zM13 3h8v8h-8zm2 2v4h4V5zm1 1h2v2h-2zM3 13h8v8H3zm2 2v4h4v-4zm1 1h2v2H6z" fill={color} />}{<Path d="M17 12.6a2.2 2.2 0 110 4.4 2.2 2.2 0 010-4.4zM12.8 21.6c0-2.4 1.9-3.9 4.2-3.9s4.2 1.5 4.2 3.9z" fill={color} />}</>;
          case 'pharmacyFill':
            return <G rotation="-45" origin="12, 12">{<Path d="M7.4 7.8H12v8.4H7.4a4.2 4.2 0 010-8.4z" fill={color} />}{<Path d="M12 7.8h4.6a4.2 4.2 0 010 8.4H12z" fill={color} opacity={0.5} />}</G>;
          case 'fuelFill':
            return <>{<Path fillRule="evenodd" d="M4.6 4.4a2 2 0 012-2h6.8a2 2 0 012 2v15.8h1.1v1.6H3.5v-1.6h1.1zm2.2 1.9v4.4h6.4V6.3z" fill={color} />}{<Path d="M15.6 8.2l2.8 2.4v6.6a1.2 1.2 0 002.4 0V9.4l-2.6-2.6" stroke={color} strokeWidth={1.7} fill="none" strokeLinecap="round" strokeLinejoin="round" />}</>;
          case 'simFill':
            return <Path fillRule="evenodd" d="M7 2h7.6L20 7.4V20a2 2 0 01-2 2H7a2 2 0 01-2-2V4a2 2 0 012-2zm1.6 9.2v7.2h7.8v-7.2zm1.6 1.6h1.6v1.6h-1.6zm3 0h1.6v1.6h-1.6zm-3 2.6h1.6V17h-1.6zm3 0h1.6V17h-1.6z" fill={color} />;
          case 'remitFill':
            return <>{<Path fillRule="evenodd" d="M10 2.5a7.5 7.5 0 016.9 4.6h-2.2a5.6 5.6 0 00-2.2-2.5c.4.8.7 1.6.9 2.5h-1.9a8 8 0 00-1.5-2.9 8 8 0 00-1.5 2.9H6.6c.2-.9.5-1.7.9-2.5A5.6 5.6 0 004.4 9h3c-.1.5-.1 1-.1 1.5s0 1 .1 1.5h-3a5.6 5.6 0 003.1 4.4c-.4-.8-.7-1.6-.9-2.5h1.9c.3 1 .8 2 1.5 2.9v2.2A7.5 7.5 0 0110 2.5zm-.7 6.5h1.4c.1.5.1 1 .1 1.5s0 1-.1 1.5H9.3c-.1-.5-.1-1-.1-1.5s0-1 .1-1.5z" fill={color} />}{<Path d="M13 13.6h6.2v-2.3l3.3 3.6-3.3 3.6v-2.3H13zM19.5 20.4h-6.2v2.3L10 19.1l3.3-3.6v2.3h6.2z" fill={color} />}</>;
          case 'loungeFill':
            return <Path fillRule="evenodd" d="M6.5 4h11A2.5 2.5 0 0120 6.5V10a2.5 2.5 0 00-2.5 2.5V14h-11v-1.5A2.5 2.5 0 004 10V6.5A2.5 2.5 0 016.5 4zM2 12.5a2 2 0 014 0V15.5h12v-3a2 2 0 014 0V18a1.5 1.5 0 01-1.5 1.5H20V21h-2.2v-1.5H6.2V21H4v-1.5h-.5A1.5 1.5 0 012 18z" fill={color} />;
          case 'truck':
            return <>{P('M2.5 6.5h10.5v9.5H2.5zM13 9.5h4.2l3.3 3.4v3.1H13z')}{<Circle cx={6.5} cy={17.2} r={1.8} {...common} />}{<Circle cx={16.8} cy={17.2} r={1.8} {...common} />}</>;
          case 'clock':
            return <>{<Circle cx={12} cy={12} r={9} {...common} />}{P('M12 7.2V12l3.2 2')}</>;
          case 'minus':
            return P('M5 12h14');
          case 'handCash':
            return <>{<Circle cx={14.5} cy={7} r={3.2} {...common} />}{P('M2.5 14.5h3.2l3.1 1.4h3.6a1.6 1.6 0 010 3.2H8.2M12.4 16.2l5.3-2.2a1.7 1.7 0 012.2 2.3l-.1.1-7 4.1a3 3 0 01-2.3.3L5.7 19.5H2.5')}</>;
          case 'messenger':
            return <>{P('M12 3c-5 0-9 3.7-9 8.3 0 2.5 1.2 4.7 3.1 6.2V21l3-1.7c.9.3 1.9.4 2.9.4 5 0 9-3.7 9-8.4S17 3 12 3z')}{P('M7.2 13.6l3.1-3.3 2.3 2.1 3.9-2.2-3.1 3.3-2.3-2.1z')}</>;
          case 'storeFront':
            return <>{P('M3.5 9.5L5 4h14l1.5 5.5M3.5 9.5a2.8 2.8 0 005.6 0 2.9 2.9 0 005.8 0 2.8 2.8 0 005.6 0M5 11.8V20h14v-8.2M9.5 20v-5h5v5')}</>;
          case 'download':
            return P('M12 4v11M7 10l5 5 5-5M5 19h14');
          case 'print':
            return <>{P('M7 9V4h10v5')}{<Rect x={3.5} y={9} width={17} height={8} rx={2} {...common} />}{P('M7 14h10v6H7z')}</>;
          case 'trash':
            return P('M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3');
          case 'pause':
            return P('M9 6v12M15 6v12');
          case 'play':
            return P('M8 5l11 7-11 7z');
          case 'coinsFill':
            return <>{<Path d="M12 3.4c4.4 0 7.6 1.5 7.6 3.3S16.4 10 12 10 4.4 8.5 4.4 6.7 7.6 3.4 12 3.4z" fill={color} />}{<Path d="M4.4 9.3c0 1.8 3.2 3.3 7.6 3.3s7.6-1.5 7.6-3.3v2.5c0 1.8-3.2 3.3-7.6 3.3s-7.6-1.5-7.6-3.3z" fill={color} />}{<Path d="M4.4 14.4c0 1.8 3.2 3.3 7.6 3.3s7.6-1.5 7.6-3.3v2.5c0 1.8-3.2 3.3-7.6 3.3s-7.6-1.5-7.6-3.3z" fill={color} />}</>;
          case 'tagFill':
            return <Path fillRule="evenodd" d="M2.8 12.1V4.5a1.7 1.7 0 011.7-1.7h7.6c.45 0 .88.18 1.2.5l7.4 7.4a1.7 1.7 0 010 2.4l-7.6 7.6a1.7 1.7 0 01-2.4 0L3.3 13.3a1.7 1.7 0 01-.5-1.2zm4.6-2.9a1.8 1.8 0 100-3.6 1.8 1.8 0 000 3.6z" fill={color} />;
          case 'couponFill':
            return <Path fillRule="evenodd" d="M2.4 7a2 2 0 012-2h15.2a2 2 0 012 2v2.6a2.4 2.4 0 000 4.8V17a2 2 0 01-2 2H4.4a2 2 0 01-2-2v-2.6a2.4 2.4 0 000-4.8zm12.6 1.1l1.3 1-6.2 7.8-1.3-1zM9.3 8.2a1.55 1.55 0 110 3.1 1.55 1.55 0 010-3.1zm5.4 4.5a1.55 1.55 0 110 3.1 1.55 1.55 0 010-3.1z" fill={color} />;
          case 'giftFill':
            return <>{<Path d="M12 8C11 5.1 7 4.5 7 6.8 7 8 9.6 8 12 8zm0 0c1-2.9 5-3.5 5-1.2C17 8 14.4 8 12 8z" fill={color} />}{<Path fillRule="evenodd" d="M2.8 8.2h18.4v3.6H2.8zm1.3 4.9h15.8v7.1a1 1 0 01-1 1H5.1a1 1 0 01-1-1zM10.9 8.2h2.2v13h-2.2z" fill={color} />}</>;
          // AppO Social
          case 'comment':
            return P('M12 3.5c-4.9 0-8.5 3.4-8.5 7.7 0 2 .8 3.8 2.2 5.2L4.5 20.5l4.3-1.6c1 .3 2.1.5 3.2.5 4.9 0 8.5-3.4 8.5-7.7S16.9 3.5 12 3.5z');
          case 'paperPlane':
            return <>{P('M21 3.5L3.5 10.2l7.5 2.6 2.6 7.7z')}{P('M21 3.5L11 12.8')}</>;
          case 'bookmark':
            return P('M6.5 3.5h11a1 1 0 011 1v16l-6.5-4.2L5.5 20.5v-16a1 1 0 011-1z');
          case 'bookmarkFill':
            return <Path d="M6.5 3.5h11a1 1 0 011 1v16l-6.5-4.2L5.5 20.5v-16a1 1 0 011-1z" fill={color} />;
          case 'reels':
            return <>{<Rect x={3} y={3} width={18} height={18} rx={4.5} {...common} />}{P('M3 8.5h18M8 3l3 5.5M14 3l3 5.5')}{P('M10.5 12.2v5.1l4.2-2.55z')}</>;
          case 'reelsFill':
            return <Path fillRule="evenodd" d="M7.5 2.5h9A5 5 0 0121.5 7.5v9a5 5 0 01-5 5h-9a5 5 0 01-5-5v-9a5 5 0 015-5zm-3.3 5.3h15.6a3.3 3.3 0 00-.7-1.5h-4.2l-2-3.1h-2l2 3.1h-3.3l-2-3.1h-.1a3.3 3.3 0 00-3.3 3.3zm6.3 4.4v5.1l4.2-2.55z" fill={color} />;
          case 'dots':
            return <>{<Circle cx={5} cy={12} r={1.6} fill={color} />}{<Circle cx={12} cy={12} r={1.6} fill={color} />}{<Circle cx={19} cy={12} r={1.6} fill={color} />}</>;
          case 'gallery':
            return <>{<Rect x={3} y={4} width={18} height={16} rx={3} {...common} />}{<Circle cx={8.5} cy={9.5} r={1.8} {...common} />}{P('M3.5 17l5-4.5 3.5 3 3-2.5 5.5 4.5')}</>;
          case 'searchBold':
            return <>{<Circle cx={10.5} cy={10.5} r={6.5} stroke={color} strokeWidth={2.6} fill="none" />}{<Path d="M15.5 15.5L20.5 20.5" stroke={color} strokeWidth={2.6} strokeLinecap="round" />}</>;
          case 'plusSquare':
            return <>{<Rect x={3} y={3} width={18} height={18} rx={5} {...common} />}{P('M12 8v8M8 12h8')}</>;
          case 'whatsappBrand':
            return <>{<Path d="M12 2.4a9.4 9.4 0 00-8.1 14.2l-1.5 5.4 5.5-1.45A9.4 9.4 0 1012 2.4z" fill="#25D366" />}{<Path d="M16.75 13.95c-.26-.13-1.53-.75-1.77-.84-.24-.09-.41-.13-.58.13-.17.26-.67.84-.82 1.01-.15.18-.3.2-.56.07-.26-.13-1.1-.4-2.09-1.29-.77-.69-1.29-1.53-1.45-1.79-.15-.26-.02-.4.11-.53.12-.12.26-.3.39-.45.13-.15.17-.26.26-.43.09-.18.04-.33-.02-.46-.06-.13-.58-1.4-.8-1.92-.21-.5-.42-.43-.58-.44h-.5c-.17 0-.45.06-.69.32-.24.26-.9.88-.9 2.15 0 1.27.93 2.5 1.06 2.67.13.18 1.82 2.78 4.42 3.9.62.27 1.1.43 1.47.55.62.2 1.18.17 1.63.1.5-.07 1.53-.62 1.75-1.23.22-.6.22-1.12.15-1.23-.06-.11-.24-.18-.5-.31z" fill="#FFFFFF" />}</>;
          case 'piggyFill':
            return <Path fillRule="evenodd" d="M8.1 3.9l3.2 2.6c.5-.06 1-.09 1.5-.09 4.3 0 7.8 2.7 7.8 6.1 0 1.8-1 3.5-2.5 4.6v1.8a.9.9 0 01-.9.9h-1.5a.9.9 0 01-.9-.9v-.7c-.6.1-1.3.16-2 .16s-1.4-.06-2-.16v.7a.9.9 0 01-.9.9H7.4a.9.9 0 01-.9-.9v-1.8a6.8 6.8 0 01-2-2.7h-.9A1.7 1.7 0 011.9 13V9.7h1.9v2.3c0 .2.1.3.3.3h.6a6.9 6.9 0 013-3.4zm1.6 6.6a1.2 1.2 0 100 2.4 1.2 1.2 0 000-2.4zm3.1-1.7h4.6v1.6h-4.6z" fill={color} />;
          case 'cashFill':
            return <>{<Path d="M6.4 4.4h13.4A2.2 2.2 0 0122 6.6v6.2a2.2 2.2 0 01-1.9 2.18V9.2A2.8 2.8 0 0017.3 6.4H4.3a2.2 2.2 0 012.1-2z" fill={color} opacity={0.5} />}{<Path fillRule="evenodd" d="M4.4 7.6h13.2A2.4 2.4 0 0120 10v7.2a2.4 2.4 0 01-2.4 2.4H4.4A2.4 2.4 0 012 17.2V10a2.4 2.4 0 012.4-2.4zm6.6 3.2a2.8 2.8 0 100 5.6 2.8 2.8 0 000-5.6z" fill={color} />}</>;
          case 'receiptFill':
            return <Path fillRule="evenodd" d="M4.8 2.3h14.4v19.4l-2.4-1.5-2.4 1.5-2.4-1.5-2.4 1.5-2.4-1.5-2.4 1.5zM7.4 6.2h9.2v1.8H7.4zm0 3.7h9.2v1.8H7.4zm0 3.7h5.8v1.8H7.4z" fill={color} />;
          case 'briefcaseFill':
            return <Path fillRule="evenodd" d="M9.4 2.4h5.2a2.3 2.3 0 012.3 2.3v1.2h3.7A1.7 1.7 0 0122.3 7.6v3.2H1.7V7.6A1.7 1.7 0 013.4 5.9h3.7V4.7a2.3 2.3 0 012.3-2.3zm.3 2.3a.5.5 0 00-.5.5v1.1h5.6V5.2a.5.5 0 00-.5-.5zM1.7 12.4h7.6v2h5.4v-2h7.6v7A1.7 1.7 0 0120.6 21.1H3.4a1.7 1.7 0 01-1.7-1.7z" fill={color} />;
          case 'walletFill':
            return <Path fillRule="evenodd" d="M3 6.6A2.6 2.6 0 015.6 4h10.9A1.5 1.5 0 0118 5.5V7H5.6a.55.55 0 000 1.1H19A2.2 2.2 0 0121.2 10.3v1.5h-4.8a3.2 3.2 0 000 6.4h4.8v1.1A2.2 2.2 0 0119 21.5H5.6A2.6 2.6 0 013 18.9zm13.4 6.8h4.8v3.6h-4.8a1.8 1.8 0 010-3.6z" fill={color} />;
          case 'historyFill':
            return <Path fillRule="evenodd" d="M12 2.4a9.6 9.6 0 100 19.2 9.6 9.6 0 000-19.2zm-.95 4.4h1.9v5.2l3.7 2.2-.95 1.65-4.65-2.75z" fill={color} />;
          case 'chatFill':
            return <Path d="M12 2.8c5.3 0 9.6 3.7 9.6 8.3s-4.3 8.3-9.6 8.3a11 11 0 01-2.8-.35l-5.3 2.15 1.7-4.3a7.8 7.8 0 01-2.8-5.8c0-4.6 4.3-8.3 9.2-8.3z" fill={color} />;
          case 'cardsFill':
            return <>{<Path d="M7.6 3.4h12A2.4 2.4 0 0122 5.8v6.4a2.4 2.4 0 01-2 2.37V9.3A3.4 3.4 0 0016.6 5.9H5.5a2.4 2.4 0 012.1-2.5z" fill={color} opacity={0.5} />}{<Path fillRule="evenodd" d="M4.4 7.2h12.2a2.4 2.4 0 012.4 2.4v8.6a2.4 2.4 0 01-2.4 2.4H4.4A2.4 2.4 0 012 18.2V9.6a2.4 2.4 0 012.4-2.4zM2 11.6h17v2.5H2zm2.6 4.4h4.2v1.7H4.6z" fill={color} />}</>;
          case 'minusBold':
            return <Path d="M4 10.7h16v2.6H4z" fill={color} />;
          case 'homeFill':
            return <Path d="M12 3 2.6 10.8h2.5V20a1 1 0 001 1h4.2v-5.6h3.4V21h4.2a1 1 0 001-1v-9.2h2.5z" fill={color} />;
          case 'plusBold':
            return <Path d="M10.7 4h2.6v6.7H20v2.6h-6.7V20h-2.6v-6.7H4v-2.6h6.7z" fill={color} />;

          default:
            return <Circle cx={12} cy={12} r={8} {...common} />;
        }
      })()}
    </Svg>
  );
}

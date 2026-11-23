import { createIcon } from './createIcon';

export { createIcon, type IconProps, type ShoreIcon } from './createIcon';

export const Search = createIcon(
  <>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </>,
  'Search',
);

export const Trash = createIcon(
  <>
    <path d="M4 7h16" />
    <path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
    <path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12" />
    <path d="M10 11v6" />
    <path d="M14 11v6" />
  </>,
  'Trash',
);

export const Download = createIcon(
  <>
    <path d="M12 4v12" />
    <path d="m7 11 5 5 5-5" />
    <path d="M5 20h14" />
  </>,
  'Download',
);

export const X = createIcon(
  <>
    <path d="M6 6l12 12" />
    <path d="M18 6 6 18" />
  </>,
  'X',
);

export const Settings = createIcon(
  <>
    <circle cx="12" cy="12" r="3" />
    <path d="M12 3v2.2M12 18.8V21M4.9 6.3l1.6 1.6M17.5 16.1l1.6 1.6M3 12h2.2M18.8 12H21M4.9 17.7l1.6-1.6M17.5 7.9l1.6-1.6" />
  </>,
  'Settings',
);

export const Upload = createIcon(
  <>
    <path d="M12 20V8" />
    <path d="m7 13 5-5 5 5" />
    <path d="M5 4h14" />
  </>,
  'Upload',
);

export const Plus = createIcon(
  <>
    <path d="M12 5v14" />
    <path d="M5 12h14" />
  </>,
  'Plus',
);

export const Check = createIcon(<path d="m5 12 5 5L20 7" />, 'Check');

export const Minus = createIcon(<path d="M5 12h14" />, 'Minus');

export const ChevronDown = createIcon(<path d="m6 9 6 6 6-6" />, 'ChevronDown');

export const ChevronUp = createIcon(<path d="m18 15-6-6-6 6" />, 'ChevronUp');

export const ChevronRight = createIcon(<path d="m9 6 6 6-6 6" />, 'ChevronRight');

export const ChevronLeft = createIcon(<path d="m15 6-6 6 6 6" />, 'ChevronLeft');

export const ArrowLeft = createIcon(
  <>
    <path d="M19 12H5" />
    <path d="m11 6-6 6 6 6" />
  </>,
  'ArrowLeft',
);

export const ArrowRight = createIcon(
  <>
    <path d="M5 12h14" />
    <path d="m13 6 6 6-6 6" />
  </>,
  'ArrowRight',
);

export const ExternalLink = createIcon(
  <>
    <path d="M14 4h6v6" />
    <path d="M10 14 20 4" />
    <path d="M20 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h5" />
  </>,
  'ExternalLink',
);

export const Bell = createIcon(
  <>
    <path d="M6 16h12l-1.2-2.2a5.5 5.5 0 0 1-.8-2.8V9a5 5 0 0 0-10 0v2a5.5 5.5 0 0 1-.8 2.8L6 16Z" />
    <path d="M10 19a2 2 0 0 0 4 0" />
  </>,
  'Bell',
);

export const MoreHorizontal = createIcon(
  <>
    <circle cx="6" cy="12" r="1" fill="currentColor" stroke="none" />
    <circle cx="12" cy="12" r="1" fill="currentColor" stroke="none" />
    <circle cx="18" cy="12" r="1" fill="currentColor" stroke="none" />
  </>,
  'MoreHorizontal',
);

export const Refresh = createIcon(
  <>
    <path d="M20 12a8 8 0 1 1-2.3-5.7" />
    <path d="M20 4v5h-5" />
  </>,
  'Refresh',
);

export const Filter = createIcon(
  <path d="M4 5h16l-6 7.5V19l-4 2v-8.5L4 5Z" />,
  'Filter',
);

export const Copy = createIcon(
  <>
    <rect x="9" y="9" width="11" height="11" rx="2" />
    <path d="M5 15V5a2 2 0 0 1 2-2h10" />
  </>,
  'Copy',
);

export const Eye = createIcon(
  <>
    <path d="M2.5 12S6 6 12 6s9.5 6 9.5 6-3.5 6-9.5 6S2.5 12 2.5 12Z" />
    <circle cx="12" cy="12" r="2.5" />
  </>,
  'Eye',
);

export const EyeOff = createIcon(
  <>
    <path d="M3 3l18 18" />
    <path d="M10.6 6.3A8.5 8.5 0 0 1 12 6c6 0 9.5 6 9.5 6a14 14 0 0 1-3.2 3.6" />
    <path d="M6.2 6.7A14 14 0 0 0 2.5 12S6 18 12 18c1.1 0 2.1-.2 3-.5" />
  </>,
  'EyeOff',
);

export const Menu = createIcon(
  <>
    <path d="M4 7h16" />
    <path d="M4 12h16" />
    <path d="M4 17h16" />
  </>,
  'Menu',
);

export const Home = createIcon(
  <>
    <path d="m4 11 8-7 8 7" />
    <path d="M6 10.5V19a1 1 0 0 0 1 1h4v-5h2v5h4a1 1 0 0 0 1-1v-8.5" />
  </>,
  'Home',
);

export const Image = createIcon(
  <>
    <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
    <circle cx="9" cy="10" r="1.5" />
    <path d="m7.5 17.5 3.5-4 2.5 3 2-2.5 3.5 3.5" />
  </>,
  'Image',
);

export const Video = createIcon(
  <>
    <rect x="3.5" y="6" width="12" height="12" rx="2" />
    <path d="m15.5 10.5 5-3v9l-5-3v-3Z" />
  </>,
  'Video',
);

export const Package = createIcon(
  <>
    <path d="M12 3 4.5 7v10L12 21l7.5-4V7L12 3Z" />
    <path d="M12 12 4.5 7.5" />
    <path d="M12 12v9" />
    <path d="M12 12 19.5 7.5" />
  </>,
  'Package',
);

export const Layers = createIcon(
  <>
    <path d="m4 8 8-4 8 4-8 4-8-4Z" />
    <path d="m4 12 8 4 8-4" />
    <path d="m4 16 8 4 8-4" />
  </>,
  'Layers',
);

export const Folder = createIcon(
  <>
    <path d="M3.5 7.5A2 2 0 0 1 5.5 5.5h4l2 2h7a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-9Z" />
  </>,
  'Folder',
);

export const User = createIcon(
  <>
    <circle cx="12" cy="9" r="3.5" />
    <path d="M5.5 19.5a6.5 6.5 0 0 1 13 0" />
  </>,
  'User',
);

export const HelpCircle = createIcon(
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M9.6 9.2a2.4 2.4 0 1 1 3.6 2.1c-.8.5-1.4 1-1.4 2.2" />
    <path d="M12 17h.01" />
  </>,
  'HelpCircle',
);

export const Zap = createIcon(<path d="M13 3 5 14h6l-1 7 9-12h-6l0-6Z" />, 'Zap');

export const Grid = createIcon(
  <>
    <rect x="4" y="4" width="6.5" height="6.5" rx="1" />
    <rect x="13.5" y="4" width="6.5" height="6.5" rx="1" />
    <rect x="4" y="13.5" width="6.5" height="6.5" rx="1" />
    <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1" />
  </>,
  'Grid',
);

export const List = createIcon(
  <>
    <path d="M8 7h12" />
    <path d="M8 12h12" />
    <path d="M8 17h12" />
    <path d="M4 7h.01" />
    <path d="M4 12h.01" />
    <path d="M4 17h.01" />
  </>,
  'List',
);

export const Sparkles = createIcon(
  <>
    <path d="M12 3.5 13.4 8.6 18.5 10 13.4 11.4 12 16.5 10.6 11.4 5.5 10 10.6 8.6 12 3.5Z" />
    <path d="M18.5 15.5 19.2 17.8 21.5 18.5 19.2 19.2 18.5 21.5 17.8 19.2 15.5 18.5 17.8 17.8 18.5 15.5Z" />
  </>,
  'Sparkles',
);

export const Clipboard = createIcon(
  <>
    <rect x="7" y="5" width="10" height="15" rx="2" />
    <path d="M9 5.5V4.5a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 4.5v1" />
  </>,
  'Clipboard',
);

export const Clock = createIcon(
  <>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5V12l3 2" />
  </>,
  'Clock',
);

export const AlertCircle = createIcon(
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 8v5" />
    <path d="M12 16h.01" />
  </>,
  'AlertCircle',
);

export const Mail = createIcon(
  <>
    <path d="M4 6h16v12H4z" />
    <path d="m4 7 8 6 8-6" />
  </>,
  'Mail',
);

export const LogOut = createIcon(
  <>
    <path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4" />
    <path d="M16 12H9" />
    <path d="m14 8 4 4-4 4" />
  </>,
  'LogOut',
);

export const Expand = createIcon(
  <>
    <path d="M4 9V4h5" />
    <path d="M15 4h5v5" />
    <path d="M20 15v5h-5" />
    <path d="M9 20H4v-5" />
  </>,
  'Expand',
);

export const Coins = createIcon(
  <>
    <ellipse cx="12" cy="6" rx="8" ry="3" />
    <path d="M4 6v4c0 1.7 3.6 3 8 3s8-1.3 8-3V6" />
    <path d="M4 10v4c0 1.7 3.6 3 8 3s8-1.3 8-3v-4" />
  </>,
  'Coins',
);

export const Wallet = createIcon(
  <>
    <rect x="3" y="6" width="18" height="13" rx="2" />
    <path d="M3 10h18" />
    <path d="M16 14.5h2" />
  </>,
  'Wallet',
);

export const QrCode = createIcon(
  <>
    <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4z" />
    <path d="M14 14h2v2h-2zM18 14h2v2h-2zM14 18h2v2h-2zM18 18h2v2h-2zM16 16h2v2h-2z" />
  </>,
  'QrCode',
);

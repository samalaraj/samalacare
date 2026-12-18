// Calm but clear design tokens: a confident blue on soft white. One palette for everyone (no theme picker).

export const colors = {
  bg: '#F2F6FC',
  card: '#FFFFFF',
  ink: '#132339',
  body: '#33445A',
  mut: '#536379',
  line: '#D3DEEC',
  tint: '#E2ECFA',
  pri: '#1D5FB4',
  priDark: '#154A8E',
  onPri: '#FFFFFF',
  sos: '#C4402B',
  sosTint: '#FBE6E1',
  ok: '#1C7A54',
  okTint: '#E1F3EA',
  star: '#C98A06',
  starOff: '#D3DCE6',
  warnBg: '#FFF4DB',
  warnLine: '#EBCF8E',
  warnInk: '#5A4510',
  waiting: '#8A6A1E',
  calm: '#EAF1FB',
  calmCircle: '#CFE0F6',
  calmInk: '#154A8E',
} as const;

export const font = {
  // Atkinson Hyperlegible: designed for low-vision readers. Loaded by each app.
  regular: 'AtkinsonHyperlegible_400Regular',
  bold: 'AtkinsonHyperlegible_700Bold',
};

export const size = {
  small: 14,
  body: 17,
  large: 20,
  title: 24,
  huge: 30,
  radius: 18,
  pad: 16,
  touch: 48, // minimum touch size
};

/** react-native-web paints the "on" thumb of a Switch teal unless told otherwise. */
export const WEB_SWITCH = { activeThumbColor: '#FFFFFF', activeTrackColor: colors.pri } as object;

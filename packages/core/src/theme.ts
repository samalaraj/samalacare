// "Blue and lavender": a soft periwinkle blue with lavender and mint, chosen for low glare
// (no bright yellow, no pure black). One palette for everyone (no theme picker).

export const colors = {
  bg: '#F5F5FA',
  card: '#FFFFFF',
  ink: '#22263A',
  body: '#3A3F58',
  mut: '#5F6380',
  line: '#E0E0EE',
  tint: '#E6E9F8',
  pri: '#4A5FB0',
  priDark: '#3A4C94',
  onPri: '#FFFFFF',
  lavender: '#E9E5F6',
  lavInk: '#6E5BAA',
  mint: '#E3F2EE',
  rose: '#F4E6EC',
  sos: '#B05A4A',
  sosTint: '#F6E6E2',
  ok: '#3F8A79',
  okTint: '#E3F2EE',
  star: '#B58C3A',
  starOff: '#DCDCEA',
  warnBg: '#FBF3E4',
  warnLine: '#E8D6B0',
  warnInk: '#5A4A1E',
  waiting: '#8A6A1E',
  calm: '#EFEDF8',
  calmCircle: '#DCD6F2',
  calmInk: '#3A4C94',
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

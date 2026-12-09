// Pale, calm design tokens from the V03 / V28 demos. One palette for everyone (no theme picker).

export const colors = {
  bg: '#F5F8FB',
  card: '#FFFFFF',
  ink: '#22313F',
  body: '#3F4C5A',
  mut: '#5B6B7A',
  line: '#DCE5EE',
  tint: '#E4EEF6',
  pri: '#3A6788',
  priDark: '#2C5470',
  onPri: '#FFFFFF',
  sos: '#A9533B',
  ok: '#2F6A52',
  okTint: '#E6F2EC',
  star: '#C9971C',
  starOff: '#D5DDE5',
  warnBg: '#FFF6E5',
  warnLine: '#EAD9B0',
  warnInk: '#5A4A1E',
  waiting: '#8A6A1E',
  calm: '#EEF4F9',
  calmCircle: '#D7E5F0',
  calmInk: '#2C5470',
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

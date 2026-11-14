export interface KeyDef {
  label: string;
  value: string;
  alternates?: string[];
  width?: 'normal' | 'wide' | 'space';
}

const key = (label: string, value = label, alternates?: string[]): KeyDef => ({ label, value, alternates });

const ACCENTS: Record<string, string[]> = {
  a: ['á', 'à', 'ã'],
  c: ['ç'],
  e: ['é', 'è', 'ê'],
  i: ['í'],
  n: ['ñ'],
  o: ['ó', 'ô'],
  u: ['ú'],
};

const letter = (label: string): KeyDef =>
  ACCENTS[label] ? { label, value: label, alternates: ACCENTS[label] } : key(label);

export const NUMBER_ROW: KeyDef[] = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'].map((label) => key(label));

export const LETTER_ROWS: KeyDef[][] = [
  'qwertyuiop'.split('').map(letter),
  'asdfghjkl'.split('').map(letter),
  'zxcvbnm'.split('').map(letter),
];

export const SYMBOL_ROWS: KeyDef[][] = [
  ['[', ']', '{', '}', '#', '%', '^', '*', '+', '='].map((label) => key(label)),
  ['-', '/', ':', ';', '(', ')', '$', '&', '@', '"'].map((label) => key(label)),
  ['.', ',', '?', '!', '~', '`', '|', '<', '>'].map((label) => key(label)),
];

export const SPACE_BAR: KeyDef = { label: 'space', value: ' ', width: 'space' };

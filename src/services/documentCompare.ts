export type DiffLine = { type: 'same' | 'added' | 'removed'; text: string };

/**
 * Line diff via longest-common-subsequence DP. Inputs are small (documents),
 * so the quadratic table is acceptable and keeps the algorithm dependency-free.
 */
export function diffLines(before: string, after: string): DiffLine[] {
  const a = before === '' ? [] : before.split('\n');
  const b = after === '' ? [] : after.split('\n');
  const table: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));

  for (let row = a.length - 1; row >= 0; row -= 1) {
    for (let column = b.length - 1; column >= 0; column -= 1) {
      table[row][column] =
        a[row] === b[column] ? table[row + 1][column + 1] + 1 : Math.max(table[row + 1][column], table[row][column + 1]);
    }
  }

  const result: DiffLine[] = [];
  let row = 0;
  let column = 0;
  while (row < a.length && column < b.length) {
    if (a[row] === b[column]) {
      result.push({ type: 'same', text: a[row] });
      row += 1;
      column += 1;
    } else if (table[row + 1][column] >= table[row][column + 1]) {
      result.push({ type: 'removed', text: a[row] });
      row += 1;
    } else {
      result.push({ type: 'added', text: b[column] });
      column += 1;
    }
  }
  for (; row < a.length; row += 1) result.push({ type: 'removed', text: a[row] });
  for (; column < b.length; column += 1) result.push({ type: 'added', text: b[column] });
  return result;
}
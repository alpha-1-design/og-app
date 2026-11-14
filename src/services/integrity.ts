import type { OgItem } from '../types/OgItem';

export interface IntegrityCheck {
  label: string;
  passed: boolean;
  detail: string;
}

export interface IntegrityReport {
  status: 'ok' | 'corrupt' | 'suspicious';
  size: number;
  entropy: number;
  trailingBytes: number;
  strings: string[];
  checks: IntegrityCheck[];
}

const PRINTABLE_RUN = /[\x20-\x7e]{6,}/g;

/** Normalized Shannon entropy in 0..1 (8 bits per byte max). */
export function shannonEntropy(bytes: Uint8Array): number {
  if (bytes.length === 0) return 0;
  const counts = new Array<number>(256).fill(0);
  for (const byte of bytes) counts[byte] += 1;
  const total = bytes.length;
  const entropy = counts.reduce((sum, count) => {
    if (count === 0) return sum;
    const probability = count / total;
    return sum - probability * Math.log2(probability);
  }, 0);
  return entropy / 8;
}

function startsWith(bytes: Uint8Array, signature: number[]): boolean {
  return signature.every((value, index) => bytes[index] === value);
}

function lastIndexOfSignature(bytes: Uint8Array, signature: number[]): number {
  outer: for (let index = bytes.length - signature.length; index >= 0; index -= 1) {
    for (let offset = 0; offset < signature.length; offset += 1) {
      if (bytes[index + offset] !== signature[offset]) continue outer;
    }
    return index;
  }
  return -1;
}

/** Bytes appended past a container's declared end marker, when one is known. */
export function trailingDataAfterEof(bytes: Uint8Array, kind: OgItem['kind']): number {
  if (kind === 'document') {
    const end = lastIndexOfSignature(bytes, [...'%%EOF'].map((char) => char.charCodeAt(0)));
    return end === -1 ? 0 : bytes.length - (end + 5);
  }
  if (kind === 'archive') {
    const eocd = lastIndexOfSignature(bytes, [0x50, 0x4b, 0x05, 0x06]);
    return eocd === -1 ? 0 : Math.max(0, bytes.length - (eocd + 22));
  }
  return 0;
}

const KIND_SIGNATURES: Record<string, number[]> = {
  document: [0x25, 0x50, 0x44, 0x46], // %PDF
  image: [0x89, 0x50, 0x4e, 0x47], // PNG
};

const ALT_SIGNATURES: Record<string, number[][]> = {
  image: [
    [0xff, 0xd8, 0xff], // JPEG
    [0x47, 0x49, 0x46, 0x38], // GIF8
  ],
  archive: [
    [0x50, 0x4b, 0x03, 0x04], // ZIP local header
  ],
};

export function inspectBytes(
  bytes: Uint8Array,
  item: Pick<OgItem, 'kind' | 'title' | 'mime'>,
): IntegrityReport {
  const checks: IntegrityCheck[] = [];
  const size = bytes.length;

  if (size === 0) {
    checks.push({ label: 'Non-empty file', passed: false, detail: 'The file is zero bytes.' });
  }

  const expected = KIND_SIGNATURES[item.kind];
  const accepted = expected ? [expected, ...(ALT_SIGNATURES[item.kind] ?? [])] : ALT_SIGNATURES[item.kind] ?? [];
  if (accepted.length > 0) {
    const matched = accepted.some((signature) => startsWith(bytes, signature));
    checks.push({
      label: 'Known header signature',
      passed: matched,
      detail: matched ? 'Matches a recognized format header.' : `None of the expected signatures for ${item.kind} were found.`,
    });
  }

  if (item.kind === 'document') {
    const trailer = lastIndexOfSignature(bytes, [...'%%EOF'].map((char) => char.charCodeAt(0))) !== -1;
    checks.push({
      label: 'PDF trailer present',
      passed: trailer,
      detail: trailer ? 'Found %%EOF.' : 'Missing %%EOF; the file may be truncated.',
    });
  }

  if (item.kind === 'archive') {
    const eocd = lastIndexOfSignature(bytes, [0x50, 0x4b, 0x05, 0x06]) !== -1;
    checks.push({
      label: 'Archive directory present',
      passed: eocd,
      detail: eocd ? 'Found the end-of-central-directory record.' : 'Missing central directory; the archive is likely truncated.',
    });
  }

  const entropy = shannonEntropy(bytes);
  const looksEncrypted = size > 4096 && entropy > 0.98;
  if (looksEncrypted) {
    checks.push({
      label: 'Entropy scan',
      passed: false,
      detail: `Entropy ${(entropy * 100).toFixed(1)}% — consistent with encryption or packed data.`,
    });
  }

  const trailingBytes = trailingDataAfterEof(bytes, item.kind);
  if (trailingBytes > 64) {
    checks.push({
      label: 'Trailing data',
      passed: false,
      detail: `${trailingBytes} bytes appear after the declared end of the file.`,
    });
  }

  const text = new TextDecoder('latin1').decode(bytes);
  const strings = [...text.matchAll(PRINTABLE_RUN)]
    .map((match) => match[0].trim())
    .filter((value) => !/^[\s\d]+$/.test(value))
    .slice(0, 20);

  const structuralFailure = size === 0 || checks.some(
    (check) => !check.passed && check.label !== 'Entropy scan' && check.label !== 'Trailing data',
  );
  const status: IntegrityReport['status'] = structuralFailure ? 'corrupt' : checks.some((check) => !check.passed) ? 'suspicious' : 'ok';

  return { status, size, entropy, trailingBytes, strings, checks };
}
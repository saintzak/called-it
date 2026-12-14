const BASE58_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const BASE58_MAP = new Map<string, number>();
for (let i = 0; i < BASE58_ALPHABET.length; i += 1) {
  BASE58_MAP.set(BASE58_ALPHABET[i]!, i);
}

const BASE58_REGEX = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/**
 * Decode a base58 string to bytes without external runtime dependencies.
 * Returns null if invalid characters exist.
 */
export function decodeBase58(input: string): Uint8Array | null {
  if (!input || typeof input !== 'string') return null;

  let zeros = 0;
  while (zeros < input.length && input[zeros] === '1') {
    zeros += 1;
  }

  const size = ((input.length - zeros) * 733) / 1000 + 1;
  const b256 = new Uint8Array(Math.floor(size));
  let length = 0;

  for (let i = zeros; i < input.length; i += 1) {
    const ch = input[i]!;
    const val = BASE58_MAP.get(ch);
    if (val === undefined) return null;

    let carry = val;
    let j = 0;
    for (let it = b256.length - 1; (carry !== 0 || j < length) && it >= 0; it -= 1, j += 1) {
      carry += 58 * (b256[it] ?? 0);
      b256[it] = carry % 256;
      carry = Math.floor(carry / 256);
    }
    length = j;
  }

  let start = b256.length - length;
  while (start < b256.length && b256[start] === 0) {
    start += 1;
  }

  const out = new Uint8Array(zeros + (b256.length - start));
  for (let i = 0; i < zeros; i += 1) out[i] = 0;
  let idx = zeros;
  for (let i = start; i < b256.length; i += 1) {
    out[idx] = b256[i] ?? 0;
    idx += 1;
  }
  return out;
}

/**
 * Validate a Solana public key / mint / pool address (valid base58 encoding of exactly 32 bytes).
 */
export function isValidSolanaAddress(value: string): boolean {
  if (!BASE58_REGEX.test(value)) return false;
  const decoded = decodeBase58(value);
  return decoded !== null && decoded.length === 32;
}

import { isValidSolanaAddress } from './base58.js';

export type IntakeSource =
  | 'geckoterminal'
  | 'dexscreener'
  | 'pumpfun'
  | 'birdeye'
  | 'solana_uri'
  | 'raw_address';

export type IntakeKind = 'mint' | 'pool' | 'wallet_or_mint';

export interface ParsedTokenIntake {
  kind: IntakeKind;
  address: string;
  source: IntakeSource;
}

export interface ParsedProfileQr {
  addressOrDomain: string;
  isDomain: boolean;
  source: 'calledit_qr' | 'solana_uri' | 'skr_domain' | 'raw_address';
}

const BASE58_TOKEN_RE = /[1-9A-HJ-NP-Za-km-z]{32,44}/g;
const SKR_DOMAIN_RE = /^([a-z0-9][a-z0-9-]{0,62})\.skr$/i;

function firstValidAddress(text: string): string | null {
  const matches = text.match(BASE58_TOKEN_RE);
  if (!matches) return null;
  for (const candidate of matches) {
    if (isValidSolanaAddress(candidate)) return candidate;
  }
  return null;
}

/**
 * Parse shared text, URL, or QR payload from X, Telegram, Chrome, or Solana Pay into a Solana target.
 */
export function parseTokenIntake(rawInput: string): ParsedTokenIntake | null {
  if (typeof rawInput !== 'string') return null;
  const text = rawInput.trim();
  if (!text) return null;

  // Extract first URL if embedded inside noisy share text (e.g. from X or Telegram)
  const urlMatch = text.match(/https?:\/\/[^\s"'<>]+/i);
  const candidateUrl = urlMatch ? urlMatch[0] : null;

  if (candidateUrl) {
    try {
      const u = new URL(candidateUrl);
      const host = u.hostname.toLowerCase().replace(/^www\./, '');
      const segments = u.pathname.split('/').filter(Boolean);

      if (host === 'geckoterminal.com' || host.endsWith('.geckoterminal.com')) {
        // /solana/pools/<pool> or /solana/tokens/<mint> (or with locale prefix like /en/solana/...)
        const solIdx = segments.findIndex((s) => s.toLowerCase() === 'solana');
        if (solIdx >= 0 && segments.length >= solIdx + 3) {
          const kindSeg = segments[solIdx + 1]?.toLowerCase();
          const addr = segments[solIdx + 2];
          if (addr && isValidSolanaAddress(addr)) {
            if (kindSeg === 'pools') return { kind: 'pool', address: addr, source: 'geckoterminal' };
            if (kindSeg === 'tokens') return { kind: 'mint', address: addr, source: 'geckoterminal' };
          }
        }
      }

      if (host === 'dexscreener.com' || host.endsWith('.dexscreener.com')) {
        if (segments[0]?.toLowerCase() === 'solana' && segments[1] && isValidSolanaAddress(segments[1])) {
          return { kind: 'pool', address: segments[1], source: 'dexscreener' };
        }
      }

      if (host === 'pump.fun' || host.endsWith('.pump.fun')) {
        const last = segments[segments.length - 1];
        if (last && isValidSolanaAddress(last)) {
          return { kind: 'mint', address: last, source: 'pumpfun' };
        }
      }

      if (host === 'birdeye.so' || host.endsWith('.birdeye.so')) {
        const tokenIdx = segments.findIndex((s) => s.toLowerCase() === 'token');
        const addr = tokenIdx >= 0 ? segments[tokenIdx + 1] : undefined;
        if (addr && isValidSolanaAddress(addr)) {
          return { kind: 'mint', address: addr, source: 'birdeye' };
        }
      }

      // Generic URL query param fallback (?spl-token=... or ?token=... or path segment)
      const qToken = u.searchParams.get('spl-token') ?? u.searchParams.get('token') ?? u.searchParams.get('mint');
      if (qToken && isValidSolanaAddress(qToken)) {
        return { kind: 'mint', address: qToken, source: 'raw_address' };
      }
    } catch {
      // Ignore invalid URL and continue to scheme/raw address checks
    }
  }

  // solana:<address>?... (Solana Pay or URI)
  const solSchemeMatch = text.match(/solana:([1-9A-HJ-NP-Za-km-z]{32,44})(?:[?&#\s]|$)/i);
  if (solSchemeMatch?.[1] && isValidSolanaAddress(solSchemeMatch[1])) {
    const splMatch = text.match(/[?&]spl-token=([1-9A-HJ-NP-Za-km-z]{32,44})/i);
    if (splMatch?.[1] && isValidSolanaAddress(splMatch[1])) {
      return { kind: 'mint', address: splMatch[1], source: 'solana_uri' };
    }
    return { kind: 'wallet_or_mint', address: solSchemeMatch[1], source: 'solana_uri' };
  }

  const rawAddr = firstValidAddress(text);
  if (rawAddr) {
    return { kind: 'wallet_or_mint', address: rawAddr, source: 'raw_address' };
  }

  return null;
}

/**
 * Parse a caller profile QR or manual input (address, calledit:caller:<addr>, solana:<addr>, or name.skr).
 */
export function parseProfileInput(rawInput: string): ParsedProfileQr | null {
  if (typeof rawInput !== 'string') return null;
  const text = rawInput.trim();
  if (!text) return null;

  const auditMatch = text.match(/^calledit:\/{2,3}audit\?addr=([1-9A-HJ-NP-Za-km-z]{32,44})(?:[&#\s]|$)/i);
  if (auditMatch?.[1] && isValidSolanaAddress(auditMatch[1])) {
    return { addressOrDomain: auditMatch[1], isDomain: false, source: 'calledit_qr' };
  }

  const calledItMatch = text.match(/^calledit:(?:\/\/)?caller\/?([1-9A-HJ-NP-Za-km-z]{32,44})$/i)
    ?? text.match(/^calledit:caller:([1-9A-HJ-NP-Za-km-z]{32,44})$/i);
  if (calledItMatch?.[1] && isValidSolanaAddress(calledItMatch[1])) {
    return { addressOrDomain: calledItMatch[1], isDomain: false, source: 'calledit_qr' };
  }

  const solMatch = text.match(/^solana:([1-9A-HJ-NP-Za-km-z]{32,44})(?:[?#]|$)/i);
  if (solMatch?.[1] && isValidSolanaAddress(solMatch[1])) {
    return { addressOrDomain: solMatch[1], isDomain: false, source: 'solana_uri' };
  }

  const domMatch = SKR_DOMAIN_RE.exec(text);
  if (domMatch) {
    return { addressOrDomain: text.toLowerCase(), isDomain: true, source: 'skr_domain' };
  }

  const addr = firstValidAddress(text);
  if (addr) {
    return { addressOrDomain: addr, isDomain: false, source: 'raw_address' };
  }

  return null;
}

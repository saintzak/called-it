import type { CallDirection, CallHorizonSec } from './memo.js';

export interface HedgeCandidate {
  signature: string;
  mint: string;
  direction: CallDirection;
  blockTime: number;
  horizonSec: CallHorizonSec;
}

/**
 * Flag calls where the same caller opened opposite directions (U and D)
 * on the same mint with overlapping time windows [blockTime, blockTime + horizonSec).
 */
export function detectHedgedCalls(calls: readonly HedgeCandidate[]): Set<string> {
  const hedged = new Set<string>();
  const byMint = new Map<string, HedgeCandidate[]>();

  for (const c of calls) {
    const arr = byMint.get(c.mint);
    if (arr) arr.push(c);
    else byMint.set(c.mint, [c]);
  }

  for (const list of byMint.values()) {
    for (let i = 0; i < list.length; i += 1) {
      const a = list[i]!;
      const aEnd = a.blockTime + a.horizonSec;
      for (let j = i + 1; j < list.length; j += 1) {
        const b = list[j]!;
        if (a.direction === b.direction) continue;
        const bEnd = b.blockTime + b.horizonSec;
        const overlaps = a.blockTime < bEnd && b.blockTime < aEnd;
        if (overlaps) {
          hedged.add(a.signature);
          hedged.add(b.signature);
        }
      }
    }
  }

  return hedged;
}

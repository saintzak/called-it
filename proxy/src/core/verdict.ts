import type { PortfolioScoreSummary } from './score.js';

export type VerdictMode = 'self' | 'audit';
export type VerdictTone = 'neutral' | 'caution' | 'positive';

export interface CallerVerdict {
  mode: VerdictMode;
  tone: VerdictTone;
  headline: string;
  verdictLabel: string;
  explanation: string;
  flagsSummary: string | null;
}

function pct(val: number): string {
  return `${Math.round(val * 100)}%`;
}

/**
 * Produce a plain-language decision verdict grounded in sample size n and 95% Wilson CI.
 */
export function buildVerdict(summary: PortfolioScoreSummary, mode: VerdictMode): CallerVerdict {
  const { n, wins, center, low, high } = summary.wilsonVsSol;
  const flags: string[] = [];
  if (summary.hedgedCalls > 0) {
    flags.push(
      summary.hedgedExcludedCount > 0
        ? `${summary.hedgedCalls} hedged (${summary.hedgedExcludedCount} excluded)`
        : `${summary.hedgedCalls} hedged`
    );
  }
  if (summary.unscorableCalls > 0) flags.push(`${summary.unscorableCalls} unscorable/dead`);
  if (summary.spoofedDroppedCount > 0) flags.push(`${summary.spoofedDroppedCount} non-signer ignored`);
  const flagsSummary = flags.length > 0 ? flags.join(' · ') : null;
  const hedgeSuffix =
    summary.hedgedExcludedCount > 0
      ? ` ${summary.hedgedExcludedCount} hedged call${summary.hedgedExcludedCount === 1 ? '' : 's'} excluded from Wilson CI.`
      : '';

  if (n === 0) {
    const emptyBase =
      summary.hedgedExcludedCount > 0
        ? `${summary.hedgedExcludedCount} closed call${summary.hedgedExcludedCount === 1 ? ' was' : 's were'} flagged as hedged and excluded from edge scoring.`
        : mode === 'self'
          ? 'Make and resolve a few calls first before sizing up real capital.'
          : 'No resolved signer-verified calls on record yet.';
    return {
      mode,
      tone: 'neutral',
      verdictLabel: mode === 'self' ? 'No resolved calls yet' : 'No verified calls yet',
      headline:
        summary.openCalls > 0
          ? `${summary.openCalls} live call${summary.openCalls === 1 ? '' : 's'} running — awaiting horizon`
          : '0 resolved calls recorded',
      explanation: emptyBase,
      flagsSummary,
    };
  }

  const statLine = `Beat SOL on ${wins}/${n} calls (${pct(center)}, 95% CI ${pct(low)}–${pct(high)})`;

  if (n < 5) {
    return {
      mode,
      tone: 'neutral',
      verdictLabel: mode === 'self' ? 'Too early — keep calling' : 'Too early to judge',
      headline: statLine,
      explanation:
        (mode === 'self'
          ? `Only ${n} resolved call${n === 1 ? '' : 's'} so far. Keep logging calls before trusting your gut with real money.`
          : `Sample size n=${n} is too small to rely on.`) + hedgeSuffix,
      flagsSummary,
    };
  }

  if (low >= 0.5 && n >= 20) {
    return {
      mode,
      tone: 'positive',
      verdictLabel: mode === 'self' ? 'Proven edge vs SOL' : 'Consistent edge vs SOL',
      headline: statLine,
      explanation:
        (mode === 'self'
          ? 'Even the lower bound of your 95% confidence interval clears 50% against holding SOL.'
          : 'Lower 95% confidence bound stays above 50% across at least 20 resolved calls.') + hedgeSuffix,
      flagsSummary,
    };
  }

  if (center >= 0.55) {
    return {
      mode,
      tone: 'caution',
      verdictLabel: mode === 'self' ? 'Early positive edge — stay small' : 'Promising, small sample',
      headline: statLine,
      explanation:
        (mode === 'self'
          ? `Above 50% so far, but 95% CI still reaches ${pct(low)}. Keep position sizes small until n ≥ 20.`
          : `Beating SOL on ${pct(center)}, though CI spans ${pct(low)}–${pct(high)}.`) + hedgeSuffix,
      flagsSummary,
    };
  }

  return {
    mode,
    tone: 'caution',
    verdictLabel: mode === 'self' ? 'Not yet — keep calling' : "Don't follow blindly",
    headline: statLine,
    explanation:
      (mode === 'self'
        ? 'Your resolved calls have not consistently beaten simply holding SOL yet. Keep paper-calling.'
        : 'Record does not reliably beat holding SOL across resolved signer-verified calls.') + hedgeSuffix,
    flagsSummary,
  };
}

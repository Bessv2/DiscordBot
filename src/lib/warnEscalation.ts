// Automatic punishments when warns pile up (like Dyno's and Carl-bot's
// "warn thresholds"): e.g. a 1-hour timeout at 3 warns, a kick at 5 and a
// ban at 7, counting warns from the last 30 days. Off until a server sets
// it in /setup → Mod-log. Stored as JSON in GuildConfig.warnEscalation.
// The parsing and "what happens now?" parts are pure (tests/warnEscalation.test.ts).

export interface EscalationConfig {
  timeoutAt: number | null;
  timeoutMinutes: number;
  kickAt: number | null;
  banAt: number | null;
  /** Count warns from this many days back; null = all of them. */
  windowDays: number | null;
}

export const NO_ESCALATION: EscalationConfig = {
  timeoutAt: null,
  timeoutMinutes: 60,
  kickAt: null,
  banAt: null,
  windowDays: 30,
};

const count = (v: unknown, max: number): number | null =>
  typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= max ? v : null;

/** Tolerates a missing or hand-edited column: anything unreadable means "off". */
export function parseEscalation(json: string | null | undefined): EscalationConfig {
  let raw: Record<string, unknown> = {};
  try {
    const v: unknown = JSON.parse(json || '{}');
    if (v && typeof v === 'object' && !Array.isArray(v)) raw = v as Record<string, unknown>;
  } catch {
    /* off */
  }
  return {
    timeoutAt: count(raw.timeoutAt, 50),
    timeoutMinutes: count(raw.timeoutMinutes, 28 * 24 * 60) ?? NO_ESCALATION.timeoutMinutes,
    kickAt: count(raw.kickAt, 50),
    banAt: count(raw.banAt, 50),
    windowDays:
      raw.windowDays === null ? null : (count(raw.windowDays, 3650) ?? NO_ESCALATION.windowDays),
  };
}

export function isEscalationOn(c: EscalationConfig): boolean {
  return c.timeoutAt !== null || c.kickAt !== null || c.banAt !== null;
}

export type EscalationAction =
  | { kind: 'timeout'; minutes: number; at: number }
  | { kind: 'kick'; at: number }
  | { kind: 'ban'; at: number };

/**
 * What to do now that a member has `warns` warns: only when the count lands
 * exactly on a threshold, so each step happens once. If two steps share a
 * number, the harsher one wins. Past the highest threshold nothing more
 * happens automatically; moderators decide.
 */
export function escalationFor(warns: number, c: EscalationConfig): EscalationAction | null {
  if (c.banAt === warns) return { kind: 'ban', at: warns };
  if (c.kickAt === warns) return { kind: 'kick', at: warns };
  if (c.timeoutAt === warns) return { kind: 'timeout', minutes: c.timeoutMinutes, at: warns };
  return null;
}

/** One line for /setup and the mod-log: "3 warns → 1h timeout · 5 → kick · 7 → ban (last 30 days)". */
export function describeEscalation(c: EscalationConfig): string {
  if (!isEscalationOn(c)) return 'off';
  const steps: [number, string][] = [];
  if (c.timeoutAt) steps.push([c.timeoutAt, `${formatMinutes(c.timeoutMinutes)} timeout`]);
  if (c.kickAt) steps.push([c.kickAt, 'kick']);
  if (c.banAt) steps.push([c.banAt, 'ban']);
  steps.sort((a, b) => a[0] - b[0]);
  return `${steps.map(([n, what]) => `${n} warns → ${what}`).join(' · ')} (${c.windowDays ? `warns from the last ${c.windowDays} days` : 'all warns'})`;
}

export function formatMinutes(min: number): string {
  if (min % 1440 === 0) return `${min / 1440}d`;
  if (min % 60 === 0) return `${min / 60}h`;
  return `${min}m`;
}

/**
 * Reads the /setup form. Blank means "off" for a step (and "all warns" for
 * the window). Anything unreadable keeps its old value and is listed, so a
 * typo never silently turns a punishment off.
 */
export function escalationFromForm(
  form: { timeoutAt: string; timeoutFor: string; kickAt: string; banAt: string; days: string },
  current: EscalationConfig,
  parseDurationMs: (s: string) => number | null,
): { config: EscalationConfig; rejected: string[] } {
  const rejected: string[] = [];
  const step = (raw: string, old: number | null, label: string): number | null => {
    const t = raw.trim();
    if (!t || t === '0') return null;
    const n = /^\d{1,2}$/.test(t) ? Number(t) : NaN;
    if (n >= 1 && n <= 50) return n;
    rejected.push(`${label} (a number of warns, 1-50)`);
    return old;
  };
  let timeoutMinutes = current.timeoutMinutes;
  if (form.timeoutFor.trim()) {
    const ms = parseDurationMs(form.timeoutFor);
    if (ms && ms >= 60_000 && ms <= 28 * 86_400_000) timeoutMinutes = Math.round(ms / 60_000);
    else rejected.push('timeout length (like 1h or 1d, at most 28d)');
  }
  let windowDays: number | null = null;
  const d = form.days.trim();
  if (d && d !== '0') {
    const n = /^\d{1,4}$/.test(d) ? Number(d) : NaN;
    if (n >= 1 && n <= 3650) windowDays = n;
    else {
      rejected.push('days (1-3650, or blank for all warns)');
      windowDays = current.windowDays;
    }
  }
  return {
    config: {
      timeoutAt: step(form.timeoutAt, current.timeoutAt, 'timeout after'),
      timeoutMinutes,
      kickAt: step(form.kickAt, current.kickAt, 'kick after'),
      banAt: step(form.banAt, current.banAt, 'ban after'),
      windowDays,
    },
    rejected,
  };
}

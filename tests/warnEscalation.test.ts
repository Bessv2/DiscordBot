import { describe, expect, it } from 'vitest';
import {
  NO_ESCALATION,
  describeEscalation,
  escalationFor,
  isEscalationOn,
  escalationFromForm,
  parseEscalation,
} from '../src/lib/warnEscalation';

describe('warn escalation', () => {
  const cfg = { timeoutAt: 3, timeoutMinutes: 60, kickAt: 5, banAt: 7, windowDays: 30 };

  it('is off for an empty or broken column', () => {
    expect(parseEscalation('')).toEqual(NO_ESCALATION);
    expect(parseEscalation('not json')).toEqual(NO_ESCALATION);
    expect(parseEscalation('[1,2]')).toEqual(NO_ESCALATION);
    expect(isEscalationOn(parseEscalation(null))).toBe(false);
  });

  it('reads a saved config and drops out-of-range values', () => {
    expect(parseEscalation(JSON.stringify(cfg))).toEqual(cfg);
    expect(parseEscalation('{"timeoutAt":0,"kickAt":2.5,"banAt":999}')).toMatchObject({
      timeoutAt: null,
      kickAt: null,
      banAt: null,
    });
    expect(parseEscalation('{"windowDays":null,"banAt":3}').windowDays).toBeNull();
  });

  it('acts only when the count lands exactly on a step', () => {
    expect(escalationFor(2, cfg)).toBeNull();
    expect(escalationFor(3, cfg)).toEqual({ kind: 'timeout', minutes: 60, at: 3 });
    expect(escalationFor(4, cfg)).toBeNull();
    expect(escalationFor(5, cfg)).toEqual({ kind: 'kick', at: 5 });
    expect(escalationFor(7, cfg)).toEqual({ kind: 'ban', at: 7 });
    expect(escalationFor(8, cfg)).toBeNull();
  });

  it('picks the harsher action when two steps share a number', () => {
    expect(escalationFor(3, { ...cfg, kickAt: 3 })?.kind).toBe('kick');
    expect(escalationFor(3, { ...cfg, kickAt: 3, banAt: 3 })?.kind).toBe('ban');
  });

  it('describes itself in one line', () => {
    expect(describeEscalation(cfg)).toBe(
      '3 warns → 1h timeout · 5 warns → kick · 7 warns → ban (warns from the last 30 days)',
    );
    expect(describeEscalation(NO_ESCALATION)).toBe('off');
    expect(describeEscalation({ ...NO_ESCALATION, banAt: 4, windowDays: null })).toBe(
      '4 warns → ban (all warns)',
    );
  });
});

describe('escalationFromForm', () => {
  const parse = (s: string) =>
    ({ '1h': 3_600_000, '2d': 172_800_000, '30s': 30_000 })[s.trim()] ?? null;
  const blank = { timeoutAt: '', timeoutFor: '', kickAt: '', banAt: '', days: '' };

  it('reads a filled form', () => {
    const r = escalationFromForm(
      { timeoutAt: '3', timeoutFor: '2d', kickAt: '5', banAt: '', days: '30' },
      NO_ESCALATION,
      parse,
    );
    expect(r.rejected).toEqual([]);
    expect(r.config).toEqual({
      timeoutAt: 3,
      timeoutMinutes: 2880,
      kickAt: 5,
      banAt: null,
      windowDays: 30,
    });
  });

  it('blank turns steps off and counts all warns', () => {
    expect(escalationFromForm(blank, NO_ESCALATION, parse).config).toMatchObject({
      timeoutAt: null,
      kickAt: null,
      banAt: null,
      windowDays: null,
    });
  });

  it('keeps the old value for typos and lists them', () => {
    const current = { ...NO_ESCALATION, kickAt: 4 };
    const r = escalationFromForm({ ...blank, kickAt: 'five', timeoutFor: '30s' }, current, parse);
    expect(r.config.kickAt).toBe(4);
    expect(r.config.timeoutMinutes).toBe(60);
    expect(r.rejected).toHaveLength(2);
  });
});

import { describe, expect, it } from 'vitest';
import { MODULES } from '../src/lib/modules';
import { PRESETS, UNTOUCHED, isPresetId, presetSwitches } from '../src/setup/presets';

describe('setup presets', () => {
  it('every preset sets every module except the ones it must never touch', () => {
    for (const p of PRESETS) {
      const sw = presetSwitches(p.id);
      for (const m of MODULES) expect(sw.has(m.id), `${p.id}/${m.id}`).toBe(!UNTOUCHED.has(m.id));
    }
  });

  it('never switches on AI triage, plugins or ban sharing', () => {
    for (const p of PRESETS) {
      for (const id of UNTOUCHED) expect(presetSwitches(p.id).get(id)).toBeUndefined();
    }
  });

  it('"Just moderation" keeps auto-mod, raid protection and logs only', () => {
    const on = [...presetSwitches('moderation')].filter(([, v]) => v).map(([k]) => k);
    expect(on.sort()).toEqual(['antiraid', 'automod', 'serverlog']);
  });

  it('"Community" adds the everyday community features, "Everything" all of them', () => {
    const c = presetSwitches('community');
    for (const id of ['welcome', 'xp', 'tickets', 'music', 'reactionroles'] as const)
      expect(c.get(id)).toBe(true);
    expect(c.get('addons')).toBe(false);
    expect([...presetSwitches('everything').values()].every(Boolean)).toBe(true);
  });

  it('recognises preset IDs', () => {
    expect(isPresetId('community')).toBe(true);
    expect(isPresetId('nope')).toBe(false);
  });
});

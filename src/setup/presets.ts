// One-click starting points for /setup: rather than deciding on 20-odd
// features one by one, an admin picks what kind of server this is and gets
// a sensible set switched on. Only switches change: every channel, role and
// setting stays, so switching a feature back on picks up where it was.
// Pure, so it's unit tested (tests/setupPresets.test.ts).
import { MODULES, ModuleId } from '../lib/modules';

export type PresetId = 'moderation' | 'community' | 'everything';

export interface Preset {
  id: PresetId;
  label: string;
  emoji: string;
  description: string;
}

export const PRESETS: Preset[] = [
  {
    id: 'moderation',
    label: 'Just moderation',
    emoji: '🛡️',
    description: 'Auto-mod, raid protection and logs. Everything else switched off.',
  },
  {
    id: 'community',
    label: 'Community server',
    emoji: '🏘️',
    description:
      'Moderation plus welcome messages, levels, role menus, tickets, suggestions, giveaways, starboard and music.',
  },
  {
    id: 'everything',
    label: 'Everything',
    emoji: '✨',
    description: 'Every feature switched on; each starts working once you pick its channel.',
  },
];

/**
 * Left as they are by every preset: AI triage costs the host money and is
 * opt-in twice, plugins are the host's own code, and ban sharing only does
 * anything once a server joins a network on purpose.
 */
export const UNTOUCHED: ReadonlySet<ModuleId> = new Set(['aitriage', 'plugins', 'bannetwork']);

const MODERATION: ModuleId[] = ['automod', 'antiraid', 'serverlog'];
const COMMUNITY: ModuleId[] = [
  ...MODERATION,
  'welcome',
  'xp',
  'reactionroles',
  'tickets',
  'suggestions',
  'giveaways',
  'starboard',
  'music',
  'joinroles',
  'tags',
  'autoresponders',
  'tempvoice',
  'announcements',
];

/** Which switches a preset sets, for every module it touches. */
export function presetSwitches(id: PresetId): Map<ModuleId, boolean> {
  const on = new Set<ModuleId>(
    id === 'moderation' ? MODERATION : id === 'community' ? COMMUNITY : MODULES.map((m) => m.id),
  );
  return new Map(
    MODULES.filter((m) => !UNTOUCHED.has(m.id)).map((m) => [m.id, on.has(m.id)] as const),
  );
}

export function isPresetId(value: string): value is PresetId {
  return PRESETS.some((p) => p.id === value);
}

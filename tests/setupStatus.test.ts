import { describe, expect, it } from 'vitest';
import {
  HostFacts,
  StatusConfig,
  homeSummary,
  featureStatuses,
  parseIntInRange,
  parseYesNo,
} from '../src/setup/status';
import { MODULES } from '../src/lib/modules';

const gc: StatusConfig = {
  modLogChannelId: null,
  appealChannelId: null,
  disabledModules: '[]',
  automodEnabled: false,
  nativeAutomod: false,
  aiTriageEnabled: false,
  aiTriageChannelId: null,
  nativeAutomodState: '{}',
  inviteFilterOn: false,
  wordFilterOn: false,
  antiRaidEnabled: false,
  welcomeEnabled: false,
  welcomeChannelId: null,
  xpEnabled: false,
  starboardChannelId: null,
  birthdayChannelId: null,
  serverLogChannelId: null,
  ticketStaffRoleId: null,
  suggestionChannelId: null,
  joinRoleIds: '[]',
  verifyRoleId: null,
  tempVoiceHubId: null,
};
const host: HostFacts = {
  messageContent: false,
  guildMembers: false,
  music: false,
  twitchOrYoutube: false,
  modRoleCount: 0,
  adminRoleCount: 0,
};
const byId = (cfg: StatusConfig, h: HostFacts = host) =>
  new Map(featureStatuses(cfg, h).map((s) => [s.id, s]));

describe('featureStatuses', () => {
  it('lists the three essentials plus every module, at most 25 per menu group', () => {
    const all = featureStatuses(gc, host);
    expect(all).toHaveLength(MODULES.length + 3);
    for (const g of ['Moderation', 'Community', 'Music & media'])
      expect(all.filter((s) => s.group === g).length).toBeLessThanOrEqual(25);
  });

  it('flags a missing mod-log channel as needing attention', () => {
    expect(byId(gc).get('modlog')!.state).toBe('needs');
    expect(byId({ ...gc, modLogChannelId: '1' }).get('modlog')!.state).toBe('on');
  });

  it('shows switched-off modules as off', () => {
    expect(byId({ ...gc, disabledModules: '["tickets"]' }).get('tickets')!.state).toBe('off');
    expect(byId(gc).get('xp')!.state).toBe('off');
  });

  it("warns when a feature is on but the host hasn't enabled the intent it needs", () => {
    expect(byId({ ...gc, antiRaidEnabled: true }).get('antiraid')!.state).toBe('needs');
    expect(
      byId({ ...gc, antiRaidEnabled: true }, { ...host, guildMembers: true }).get('antiraid')!
        .state,
    ).toBe('on');
    expect(byId({ ...gc, automodEnabled: true, wordFilterOn: true }).get('automod')!.state).toBe(
      'needs',
    );
    expect(byId({ ...gc, automodEnabled: true }).get('automod')!.state).toBe('on');
  });

  it('marks features with nowhere to post as "not set up yet", not as a problem', () => {
    expect(byId(gc).get('starboard')!.state).toBe('idle');
    expect(byId(gc).get('serverlog')!.state).toBe('idle');
    expect(byId(gc).get('tempvoice')!.state).toBe('idle');
    expect(byId({ ...gc, serverLogChannelId: '9' }).get('serverlog')!.state).toBe('on');
    expect(byId({ ...gc, starboardChannelId: '5' }).get('starboard')!.state).toBe('on');
    expect(
      byId({ ...gc, welcomeEnabled: true }, { ...host, guildMembers: true }).get('welcome')!.state,
    ).toBe('needs');
  });

  it('keeps every home-screen section within the 1024-character embed field limit', () => {
    const home = homeSummary(featureStatuses(gc, host));
    for (const f of home.groups) expect(f.value.length).toBeLessThanOrEqual(1024);
    expect((home.attention ?? '').length).toBeLessThanOrEqual(1024);
  });
});

describe('new modules', () => {
  it('join roles warn without Server Members, but the Verify button alone is fine', () => {
    expect(byId({ ...gc, joinRoleIds: '["1"]' }).get('joinroles')!.state).toBe('needs');
    expect(byId({ ...gc, verifyRoleId: '2' }).get('joinroles')!.state).toBe('on');
    expect(byId(gc).get('joinroles')!.state).toBe('idle');
  });

  it('auto-responders need Message Content', () => {
    expect(byId(gc).get('autoresponders')!.state).toBe('needs');
    expect(byId(gc, { ...host, messageContent: true }).get('autoresponders')!.state).toBe('on');
  });

  it('shows every feature on the home screen exactly once', () => {
    const home = homeSummary(featureStatuses(gc, host));
    const shown =
      home.essentials.split('\n').length +
      home.groups.reduce((n, g) => n + g.value.split(' · ').length, 0);
    expect(shown).toBe(MODULES.length + 3);
  });
});

describe('parseIntInRange', () => {
  it('accepts whole numbers in range only', () => {
    expect(parseIntInRange(' 5 ', 1, 10)).toBe(5);
    expect(parseIntInRange('0', 1, 10)).toBeNull();
    expect(parseIntInRange('11', 1, 10)).toBeNull();
    expect(parseIntInRange('2.5', 1, 10)).toBeNull();
    expect(parseIntInRange('five', 1, 10)).toBeNull();
    expect(parseIntInRange('', 1, 10)).toBeNull();
  });
});

describe('parseYesNo', () => {
  it('understands common yes/no answers', () => {
    expect(parseYesNo('Yes')).toBe(true);
    expect(parseYesNo('off')).toBe(false);
    expect(parseYesNo('maybe')).toBeNull();
  });
});

describe('homeSummary', () => {
  it('lists the essentials first, then one compact line per group', () => {
    const s = homeSummary([
      {
        id: 'modlog',
        name: 'Mod-log channel',
        emoji: '📋',
        group: 'Moderation',
        state: 'needs',
        detail: 'not set',
      },
      {
        id: 'automod',
        name: 'Auto-mod',
        emoji: '🛡️',
        group: 'Moderation',
        state: 'on',
        detail: 'spam',
      },
      {
        id: 'tickets',
        name: 'Tickets',
        emoji: '🎫',
        group: 'Community',
        state: 'off',
        detail: 'off',
      },
      {
        id: 'music',
        name: 'Music',
        emoji: '🎵',
        group: 'Music & media',
        state: 'needs',
        detail: 'tools missing',
      },
    ]);
    expect(s.essentials.split('\n')).toHaveLength(2);
    expect(s.essentials).toContain('Mod-log channel');
    expect(s.attention).toContain('tools missing');
    expect(s.attention).not.toContain('Mod-log'); // already shown above
    expect(s.groups.map((g) => g.name)).toEqual(['🏘️ Community', '🎵 Music & media']);
    expect(s.groups[0]!.value).toBe('⬜ Tickets');
    expect(s.onCount).toBe(3);
  });
});

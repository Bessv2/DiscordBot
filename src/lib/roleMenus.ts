// Button and dropdown role menus (the thing Carl-bot is best known for):
// members click to give themselves roles. Nothing is stored: each menu's
// roles live in its own buttons/options, so a menu works for as long as its
// message exists and there's nothing to clean up when it's deleted.
// The decisions are pure and unit tested (tests/roleMenus.test.ts).
import { PermissionFlagsBits, PermissionsBitField } from 'discord.js';

export const MAX_MENU_ROLES = 20; // 4 rows of 5 buttons; a dropdown holds up to 25

/**
 * Permissions a self-assignable role must never carry. Checked when the
 * menu is made and again on every click, since someone could add a
 * permission to the role later.
 */
const DANGEROUS = [
  PermissionFlagsBits.Administrator,
  PermissionFlagsBits.ManageGuild,
  PermissionFlagsBits.ManageRoles,
  PermissionFlagsBits.ManageChannels,
  PermissionFlagsBits.ManageMessages,
  PermissionFlagsBits.ManageWebhooks,
  PermissionFlagsBits.ManageNicknames,
  PermissionFlagsBits.ManageGuildExpressions,
  PermissionFlagsBits.ManageEvents,
  PermissionFlagsBits.ManageThreads,
  PermissionFlagsBits.KickMembers,
  PermissionFlagsBits.BanMembers,
  PermissionFlagsBits.ModerateMembers,
  PermissionFlagsBits.MentionEveryone,
  PermissionFlagsBits.MoveMembers,
  PermissionFlagsBits.MuteMembers,
  PermissionFlagsBits.DeafenMembers,
  PermissionFlagsBits.ViewAuditLog,
];

/** Names of the risky permissions a role has; empty when it's safe to hand out. */
export function dangerousPermissions(bits: bigint): string[] {
  const perms = new PermissionsBitField(bits);
  return DANGEROUS.filter((p) => perms.has(p, false)).map(
    (p) => new PermissionsBitField(p).toArray()[0]!,
  );
}

/**
 * What a click changes. Clicking a role you have removes it; clicking one
 * you don't have adds it. In a "pick one" menu, adding a role also removes
 * the menu's other roles.
 */
export function menuChanges(
  menuRoles: string[],
  memberRoles: ReadonlySet<string>,
  clicked: string[],
  single: boolean,
): { add: string[]; remove: string[] } {
  const inMenu = new Set(menuRoles);
  const picked = [...new Set(clicked)].filter((r) => inMenu.has(r));
  const remove = picked.filter((r) => memberRoles.has(r));
  let add = picked.filter((r) => !memberRoles.has(r));
  if (single && add.length) {
    add = [add[0]!];
    for (const r of menuRoles)
      if (r !== add[0] && memberRoles.has(r) && !remove.includes(r)) remove.push(r);
  }
  return { add, remove };
}

// customIds: rolemenu:b:<s|m>:<roleId> for a button, rolemenu:d:<s|m> for a dropdown.
export function buttonId(roleId: string, single: boolean): string {
  return `rolemenu:b:${single ? 's' : 'm'}:${roleId}`;
}
export function dropdownId(single: boolean): string {
  return `rolemenu:d:${single ? 's' : 'm'}`;
}
export function parseMenuId(
  id: string,
): { kind: 'b' | 'd'; single: boolean; roleId: string | null } | null {
  const m = /^rolemenu:([bd]):([sm])(?::(\d{17,20}))?$/.exec(id);
  if (!m || (m[1] === 'b') !== Boolean(m[3])) return null;
  return { kind: m[1] as 'b' | 'd', single: m[2] === 's', roleId: m[3] ?? null };
}

import { describe, expect, it } from 'vitest';
import { PermissionFlagsBits } from 'discord.js';
import {
  buttonId,
  dangerousPermissions,
  dropdownId,
  menuChanges,
  parseMenuId,
} from '../src/lib/roleMenus';

const A = '100000000000000001';
const B = '100000000000000002';
const C = '100000000000000003';

describe('role menus', () => {
  it('toggles a role in a normal menu', () => {
    expect(menuChanges([A, B], new Set(), [A], false)).toEqual({ add: [A], remove: [] });
    expect(menuChanges([A, B], new Set([A]), [A], false)).toEqual({ add: [], remove: [A] });
    expect(menuChanges([A, B], new Set([A]), [A, B], false)).toEqual({ add: [B], remove: [A] });
  });

  it('a "pick one" menu swaps the member\'s other menu role out', () => {
    expect(menuChanges([A, B, C], new Set([A, 'other']), [B], true)).toEqual({
      add: [B],
      remove: [A],
    });
    expect(menuChanges([A, B, C], new Set([B]), [B], true)).toEqual({ add: [], remove: [B] });
  });

  it('ignores roles that are not on the menu', () => {
    expect(menuChanges([A], new Set(), [B, A], false)).toEqual({ add: [A], remove: [] });
  });

  it('flags roles with risky permissions', () => {
    expect(
      dangerousPermissions(PermissionFlagsBits.SendMessages | PermissionFlagsBits.ViewChannel),
    ).toEqual([]);
    expect(dangerousPermissions(PermissionFlagsBits.Administrator)).toEqual(['Administrator']);
    expect(
      dangerousPermissions(PermissionFlagsBits.BanMembers | PermissionFlagsBits.SendMessages),
    ).toEqual(['BanMembers']);
  });

  it('round-trips button and dropdown IDs, and refuses anything else', () => {
    expect(parseMenuId(buttonId(A, true))).toEqual({ kind: 'b', single: true, roleId: A });
    expect(parseMenuId(dropdownId(false))).toEqual({ kind: 'd', single: false, roleId: null });
    expect(parseMenuId('rolemenu:b:s')).toBeNull();
    expect(parseMenuId(`rolemenu:d:m:${A}`)).toBeNull();
    expect(parseMenuId('rolemenu:x:m')).toBeNull();
  });
});

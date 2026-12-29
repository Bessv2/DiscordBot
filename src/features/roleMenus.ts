import { ButtonInteraction, ComponentType, Role, StringSelectMenuInteraction } from 'discord.js';
import { logger } from '../lib/logger';
import { isModuleEnabledForGuild } from '../lib/modules';
import { dangerousPermissions, menuChanges, parseMenuId } from '../lib/roleMenus';

/** A click on a role menu's button or dropdown (rolemenu:...). */
export async function handleRoleMenu(
  i: ButtonInteraction<'cached'> | StringSelectMenuInteraction<'cached'>,
): Promise<void> {
  const parsed = parseMenuId(i.customId);
  if (!parsed) return void (await i.deferUpdate());
  if (!(await isModuleEnabledForGuild(i.guildId, 'reactionroles'))) {
    await i.reply({ content: 'Role menus are switched off on this server.', ephemeral: true });
    return;
  }

  // The menu's roles are read from the message itself: nothing is stored.
  let menuRoles: string[];
  let clicked: string[];
  if (parsed.kind === 'b') {
    menuRoles = i.message.components.flatMap((row) =>
      'components' in row
        ? row.components
            .filter((c) => c.type === ComponentType.Button && c.customId?.startsWith('rolemenu:b:'))
            .map((c) => parseMenuId((c as { customId: string }).customId)?.roleId ?? '')
            .filter(Boolean)
        : [],
    );
    clicked = [parsed.roleId!];
  } else {
    if (!i.isStringSelectMenu()) return;
    menuRoles = i.component.options.map((o) => o.value);
    clicked = i.values;
  }

  const me = await i.guild.members.fetchMe();
  const member = i.member;
  const { add, remove } = menuChanges(
    menuRoles,
    new Set(member.roles.cache.keys()),
    clicked,
    parsed.single,
  );

  const problems: string[] = [];
  const usable = (id: string): Role | null => {
    const role = i.guild.roles.cache.get(id);
    if (!role) return null;
    if (role.managed || role.id === i.guild.id || role.position >= me.roles.highest.position) {
      problems.push(`I can't give out ${role} (it's above my role, or managed by an app)`);
      return null;
    }
    if (dangerousPermissions(role.permissions.bitfield).length) {
      problems.push(`${role} has moderator-level permissions, so it can't be self-assigned`);
      return null;
    }
    return role;
  };

  const added: string[] = [];
  const removed: string[] = [];
  for (const id of remove) {
    const role = usable(id);
    if (
      role &&
      (await member.roles.remove(role, 'Role menu').then(
        () => true,
        () => false,
      ))
    )
      removed.push(`${role}`);
  }
  for (const id of add) {
    const role = usable(id);
    if (
      role &&
      (await member.roles.add(role, 'Role menu').then(
        () => true,
        () => false,
      ))
    )
      added.push(`${role}`);
  }
  if (problems.length)
    logger.warn(
      `Role menu in guild ${i.guildId}: ${problems.join('; ').replace(/<@&(\d+)>/g, 'role $1')}`,
    );

  const lines = [
    added.length ? `✅ Added ${added.join(', ')}` : '',
    removed.length ? `➖ Removed ${removed.join(', ')}` : '',
    ...problems.map((p) => `⚠️ ${p}. Ask an admin to fix it.`),
  ].filter(Boolean);
  await i.reply({
    content: lines.join('\n') || 'Nothing changed.',
    ephemeral: true,
    allowedMentions: { parse: [] },
  });
}

import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  ChatInputCommandInteraction,
  EmbedBuilder,
  MessageActionRowComponentBuilder,
  PermissionFlagsBits,
  Role,
  SlashCommandBuilder,
  StringSelectMenuBuilder,
} from 'discord.js';
import { Command } from '../types';
import { checkRoleAssignable } from '../../lib/moderationGuard';
import { buttonId, dangerousPermissions, dropdownId } from '../../lib/roleMenus';

const ROLE_SLOTS = 10;

const data = new SlashCommandBuilder()
  .setName('rolemenu')
  .setDescription(
    'Post a menu of buttons or a dropdown that members click to give themselves roles.',
  )
  .addStringOption((o) =>
    o
      .setName('title')
      .setDescription('e.g. "Pick your pronouns" or "Games you play"')
      .setRequired(true)
      .setMaxLength(200),
  )
  .addRoleOption((o) =>
    o.setName('role1').setDescription('A role members can pick').setRequired(true),
  );
for (let n = 2; n <= ROLE_SLOTS; n++)
  data.addRoleOption((o) => o.setName(`role${n}`).setDescription('Another role (optional)'));
data
  .addStringOption((o) =>
    o.setName('description').setDescription('Text above the buttons (optional)').setMaxLength(1000),
  )
  .addStringOption((o) =>
    o
      .setName('style')
      .setDescription('Buttons (default) or a dropdown list')
      .addChoices({ name: 'Buttons', value: 'buttons' }, { name: 'Dropdown', value: 'dropdown' }),
  )
  .addBooleanOption((o) =>
    o
      .setName('pick_one')
      .setDescription('Members can only have one of these roles at a time (default: no)'),
  )
  .addChannelOption((o) =>
    o
      .setName('channel')
      .setDescription('Where to post it (default: here)')
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
  )
  .setDMPermission(false);

export const rolemenuCommand: Command = {
  data,
  scope: 'admin',
  nativePermission: PermissionFlagsBits.ManageRoles,
  async execute(interaction: ChatInputCommandInteraction) {
    if (!interaction.inCachedGuild()) return;
    const o = interaction.options;
    const roles: Role[] = [];
    for (let n = 1; n <= ROLE_SLOTS; n++) {
      const r = o.getRole(`role${n}`);
      if (r && !roles.some((x) => x.id === r.id)) {
        const full = interaction.guild.roles.cache.get(r.id);
        if (full) roles.push(full);
      }
    }
    for (const role of roles) {
      const check = await checkRoleAssignable(interaction.guild, interaction.member, role);
      if (!check.allowed) {
        await interaction.reply({
          content: `${role}: ${check.reason}`,
          ephemeral: true,
          allowedMentions: { parse: [] },
        });
        return;
      }
      const risky = dangerousPermissions(role.permissions.bitfield);
      if (risky.length) {
        await interaction.reply({
          content: `${role} has moderator-level permissions (${risky.join(', ')}), so members can't be allowed to give it to themselves.`,
          ephemeral: true,
          allowedMentions: { parse: [] },
        });
        return;
      }
    }

    const channel = o.getChannel('channel') ?? interaction.channel;
    if (!channel || !('send' in channel) || !channel.isSendable()) {
      await interaction.reply({ content: "I can't post in that channel.", ephemeral: true });
      return;
    }
    const single = o.getBoolean('pick_one') ?? false;
    const style = o.getString('style') ?? 'buttons';
    const embed = new EmbedBuilder()
      .setColor(0x5865f2)
      .setTitle(o.getString('title', true))
      .setDescription(
        `${o.getString('description') ? `${o.getString('description')}\n\n` : ''}${roles.map((r) => `• ${r}`).join('\n')}\n\n` +
          `*${single ? 'You can have one of these at a time.' : 'Pick as many as you like.'} Click again to remove a role.*`,
      );

    const rows: ActionRowBuilder<MessageActionRowComponentBuilder>[] = [];
    if (style === 'dropdown') {
      rows.push(
        new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(
          new StringSelectMenuBuilder()
            .setCustomId(dropdownId(single))
            .setPlaceholder(single ? 'Pick a role…' : 'Pick roles to add or remove…')
            .setMinValues(1)
            .setMaxValues(single ? 1 : roles.length)
            .addOptions(roles.map((r) => ({ label: r.name.slice(0, 100), value: r.id }))),
        ),
      );
    } else {
      for (let k = 0; k < roles.length; k += 5)
        rows.push(
          new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(
            ...roles
              .slice(k, k + 5)
              .map((r) =>
                new ButtonBuilder()
                  .setCustomId(buttonId(r.id, single))
                  .setLabel(r.name.slice(0, 80))
                  .setStyle(ButtonStyle.Secondary),
              ),
          ),
        );
    }
    const sent = await channel
      .send({ embeds: [embed], components: rows, allowedMentions: { parse: [] } })
      .catch(() => null);
    await interaction.reply({
      content: sent
        ? `Role menu posted in ${channel}. To change it, delete it and run \`/rolemenu\` again.`
        : `I couldn't post in ${channel}. Check I can view it and send messages there.`,
      ephemeral: true,
    });
  },
};

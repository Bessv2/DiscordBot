import { ChatInputCommandInteraction, SlashCommandBuilder } from 'discord.js';
import { Command } from '../types';
import { currentPlayer, queueEmbed, ready } from '../../music/control';

export const queueCommand: Command = {
  data: new SlashCommandBuilder()
    .setName('queue')
    .setDescription("Show what's playing and what's coming up.")
    .addIntegerOption((o) => o.setName('page').setDescription('Page number').setMinValue(1))
    .setDMPermission(false),
  scope: 'utility',
  nativePermission: null,
  async execute(interaction: ChatInputCommandInteraction) {
    if (!interaction.inCachedGuild()) return;
    if (!(await ready(interaction))) return;
    const music = currentPlayer(interaction.guild.id);
    if (!music?.current) {
      await interaction.reply({
        content: "Nothing's playing. Start something with `/play`.",
        ephemeral: true,
      });
      return;
    }
    const { embed } = queueEmbed(music, interaction.options.getInteger('page') ?? 1);
    await interaction.reply({ embeds: [embed], allowedMentions: { parse: [] } });
  },
};

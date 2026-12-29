import { ChatInputCommandInteraction, EmbedBuilder, SlashCommandBuilder } from 'discord.js';
import { Command } from '../types';
import { prisma } from '../../lib/db';

export const leaderboardCommand: Command = {
  data: new SlashCommandBuilder()
    .setName('leaderboard')
    .setDescription('Show the most active members by XP.')
    .setDMPermission(false),
  scope: 'utility',
  nativePermission: null,
  async execute(interaction: ChatInputCommandInteraction) {
    if (!interaction.inCachedGuild()) return;
    const top = await prisma.userXp.findMany({
      where: { guildId: interaction.guild.id },
      orderBy: { xp: 'desc' },
      take: 10,
    });
    if (top.length === 0) {
      await interaction.reply({ content: 'No XP data yet.', ephemeral: true });
      return;
    }
    const lines = top.map((u, i) => `**${i + 1}.** <@${u.userId}> — level ${u.level} (${u.xp} XP)`);
    await interaction.reply({
      embeds: [new EmbedBuilder().setTitle('XP Leaderboard').setDescription(lines.join('\n'))],
      allowedMentions: { parse: [] },
    });
  },
};

import { ChatInputCommandInteraction, SlashCommandBuilder } from 'discord.js';
import { Command } from '../types';
import { DJ_ONLY, canControl, listening } from '../../music/control';

export const stopCommand: Command = {
  data: new SlashCommandBuilder()
    .setName('stop')
    .setDescription('Stop the music, clear the queue, and leave the voice channel.')
    .setDMPermission(false),
  scope: 'utility',
  nativePermission: null,
  async execute(interaction: ChatInputCommandInteraction) {
    if (!interaction.inCachedGuild()) return;
    const music = await listening(interaction, { needPlaying: false });
    if (!music) return;
    if (!(await canControl(interaction.member, music, null))) {
      await interaction.reply({ content: DJ_ONLY, ephemeral: true });
      return;
    }
    music.destroy();
    await interaction.reply('⏹️ Stopped and left the voice channel.');
  },
};

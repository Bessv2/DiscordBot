import { ChatInputCommandInteraction, SlashCommandBuilder } from 'discord.js';
import { Command } from '../types';
import { currentPlayer, ready } from '../../music/control';

export const nowPlayingCommand: Command = {
  data: new SlashCommandBuilder()
    .setName('nowplaying')
    .setDescription("Show the song that's playing, with controls.")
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
    await interaction.reply({
      embeds: [music.nowPlayingEmbed()],
      components: [music.controls()],
      allowedMentions: { parse: [] },
    });
  },
};

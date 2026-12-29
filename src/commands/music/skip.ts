import { ChatInputCommandInteraction, SlashCommandBuilder } from 'discord.js';
import { Command } from '../types';
import { DJ_ONLY, canControl, listening } from '../../music/control';

export const skipCommand: Command = {
  data: new SlashCommandBuilder()
    .setName('skip')
    .setDescription('Skip the current song, or jump to a song in the queue.')
    .addIntegerOption((o) =>
      o
        .setName('to')
        .setDescription('Jump to this number in /queue (skips everything before it)')
        .setMinValue(1),
    )
    .setDMPermission(false),
  scope: 'utility',
  nativePermission: null,
  async execute(interaction: ChatInputCommandInteraction) {
    if (!interaction.inCachedGuild()) return;
    const music = await listening(interaction);
    if (!music) return;
    const to = interaction.options.getInteger('to');
    if (!(await canControl(interaction.member, music, to ? null : music.current!.requestedById))) {
      await interaction.reply({ content: DJ_ONLY, ephemeral: true });
      return;
    }
    if (to) {
      if (to > music.queue.length) {
        await interaction.reply({
          content: `There are only ${music.queue.length} songs in the queue.`,
          ephemeral: true,
        });
        return;
      }
      music.queue.splice(0, to - 1);
    }
    const title = music.current!.title;
    music.skip();
    await interaction.reply({
      content: to
        ? `⏭️ Jumped to **${music.queue[0]?.title ?? 'the next song'}**.`
        : `⏭️ Skipped **${title}**.`,
      allowedMentions: { parse: [] },
    });
  },
};

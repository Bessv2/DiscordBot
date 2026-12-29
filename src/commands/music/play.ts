import { ChatInputCommandInteraction, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import { Command } from '../types';
import { logger } from '../../lib/logger';
import { ready } from '../../music/control';
import { MAX_PLAYLIST_TRACKS, Track, UserFacingError, formatDuration } from '../../music/resolve';
import { resolveQuery } from '../../music/sources';

export const playCommand: Command = {
  data: new SlashCommandBuilder()
    .setName('play')
    .setDescription(
      'Play a song or playlist in your voice channel (YouTube, Spotify, SoundCloud, Deezer, or a name).',
    )
    .addStringOption((o) =>
      o
        .setName('song')
        .setDescription('A link (song, album or playlist), or a song name to search for')
        .setRequired(true)
        .setMaxLength(300),
    )
    .addBooleanOption((o) =>
      o.setName('next').setDescription('Put it at the front of the queue instead of the end'),
    )
    .addStringOption((o) =>
      o
        .setName('search_on')
        .setDescription('Where to search when you type a name (default: YouTube)')
        .addChoices(
          { name: 'YouTube', value: 'youtube' },
          { name: 'SoundCloud', value: 'soundcloud' },
        ),
    )
    .setDMPermission(false),
  scope: 'utility',
  nativePermission: null,
  async execute(interaction: ChatInputCommandInteraction) {
    if (!interaction.inCachedGuild()) return;
    const mod = await ready(interaction);
    if (!mod) return;
    const member = interaction.member;
    const voice = member.voice.channel;
    if (!voice) {
      await interaction.reply({ content: 'Join a voice channel first.', ephemeral: true });
      return;
    }
    const existing = mod.getPlayer(interaction.guild.id);
    if (existing && existing.channelId !== voice.id) {
      await interaction.reply({
        content: `I'm already playing in <#${existing.channelId}>. Join that channel to add songs.`,
        ephemeral: true,
      });
      return;
    }
    const me = await interaction.guild.members.fetchMe();
    const perms = voice.permissionsFor(me);
    if (!perms.has(PermissionFlagsBits.Connect) || !perms.has(PermissionFlagsBits.Speak)) {
      await interaction.reply({
        content: `I need the **Connect** and **Speak** permissions in ${voice}.`,
        ephemeral: true,
      });
      return;
    }
    if (!existing && voice.full && !perms.has(PermissionFlagsBits.MoveMembers)) {
      await interaction.reply({ content: `${voice} is full.`, ephemeral: true });
      return;
    }
    const text = interaction.channel;
    if (!text?.isSendable()) {
      await interaction.reply({
        content: "I can't post in this channel, so I'd have nowhere to show what's playing.",
        ephemeral: true,
      });
      return;
    }

    // Looking up a playlist can take a few seconds.
    await interaction.deferReply();
    const searchOn = (interaction.options.getString('search_on') ?? 'youtube') as
      'youtube' | 'soundcloud';
    let resolved;
    try {
      resolved = await resolveQuery(interaction.options.getString('song', true), searchOn);
    } catch (err) {
      if (err instanceof UserFacingError) {
        const m = err.message;
        await interaction.editReply(
          `${m[0]!.toUpperCase()}${m.slice(1)}${/[.!?]$/.test(m) ? '' : '.'}`,
        );
        return;
      }
      const missing = (err as NodeJS.ErrnoException).code === 'ENOENT';
      logger.error(
        `Music: lookup failed: ${(err as Error).message}`,
        missing
          ? mod.MISSING_BINARIES_FIX
          : 'If this keeps happening, YouTube may have changed something; restarting the bot updates yt-dlp.',
      );
      await interaction.editReply(
        missing
          ? "Music isn't fully installed on this bot yet. The host can find the fix in its log."
          : "Couldn't look that up right now. Try again in a moment.",
      );
      return;
    }
    if (resolved.tracks.length === 0) {
      await interaction.editReply('Nothing playable found for that.');
      return;
    }

    const tracks: Track[] = resolved.tracks.map((t) => ({
      ...t,
      requestedById: member.id,
      requestedByName: member.displayName,
    }));
    let player;
    try {
      player =
        mod.getPlayer(interaction.guild.id) ?? (await mod.connect(interaction.guild, voice, text));
    } catch (err) {
      logger.warn(
        `Music: could not join voice in guild ${interaction.guild.id}: ${(err as Error).message}`,
      );
      await interaction.editReply(
        "I couldn't connect to the voice channel. Try again, or check my Connect/Speak permissions there.",
      );
      return;
    }
    player.textChannel = text;
    const wasIdle = !player.current;
    const next = interaction.options.getBoolean('next') ?? false;
    const added = player.enqueue(tracks, next);
    const first = tracks[0]!;
    const name = `**${first.title}**${first.artist ? ` — ${first.artist}` : ''}`;
    const skippedNote = resolved.skipped
      ? ` (${resolved.skipped} skipped: unavailable, too long, or over ${MAX_PLAYLIST_TRACKS})`
      : '';
    const fullNote =
      added < tracks.length ? ` The queue is full, so only ${added} were added.` : '';
    await interaction.editReply({
      content: resolved.playlistTitle
        ? `📃 Queued **${added}** songs from **${resolved.playlistTitle}**${skippedNote}.${fullNote}`
        : wasIdle
          ? `▶️ Starting ${name}`
          : `➕ Queued ${name} \`${first.live ? 'LIVE' : formatDuration(first.durationSec)}\` ${next ? 'to play next' : `at #${player.queue.length}`}.${fullNote}`,
      allowedMentions: { parse: [] },
    });
  },
};

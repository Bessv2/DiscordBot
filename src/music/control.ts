// What /play, /skip, /stop, /queue, /nowplaying, /music and the
// now-playing buttons share: loading the player only when first needed,
// the "are you in the right channel / allowed to do that" checks, and the
// queue view. Light on purpose: importing this doesn't load any voice code.
import {
  ButtonInteraction,
  ChatInputCommandInteraction,
  EmbedBuilder,
  GuildMember,
  PermissionFlagsBits,
} from 'discord.js';
import { config } from '../config';
import { prisma } from '../lib/db';
import { logger } from '../lib/logger';
import { isModuleOn } from '../lib/modules';
import { memberHasPermission } from '../lib/permissions';
import { NEXT_LOOP, Track, formatDuration } from './resolve';

type PlayerModule = typeof import('./player');
type GuildMusic = import('./player').GuildMusic;
let playerModule: PlayerModule | null = null;

export async function loadPlayer(): Promise<PlayerModule | null> {
  if (playerModule) return playerModule;
  try {
    playerModule = await import('./player');
    return playerModule;
  } catch (err) {
    logger.error(
      `Music: could not load the voice library: ${(err as Error).message}`,
      'Run `npm install` again so the optional @discordjs/voice package gets installed (it needs Node.js 22.12 or newer).',
    );
    return null;
  }
}

/** For shutdown: stops playback, but only if music was ever used. */
export function stopAllMusic(): void {
  playerModule?.destroyAll();
}

/** The player for a server, without loading anything if music was never used. */
export function currentPlayer(guildId: string): GuildMusic | undefined {
  return playerModule?.getPlayer(guildId);
}

type Ix = ChatInputCommandInteraction<'cached'> | ButtonInteraction<'cached'>;

async function deny(i: Ix, content: string): Promise<null> {
  if (i.deferred || i.replied) await i.editReply(content).catch(() => undefined);
  else await i.reply({ content, ephemeral: true }).catch(() => undefined);
  return null;
}

/** Checks music is usable here at all and loads the player. Replies and returns null if not. */
export async function ready(i: Ix): Promise<PlayerModule | null> {
  if (!config.ENABLE_MUSIC)
    return deny(i, 'The person who runs this bot turned music off (ENABLE_MUSIC=false).');
  const gc = await prisma.guildConfig.findUnique({ where: { id: i.guildId } });
  if (gc && !isModuleOn(gc, 'music'))
    return deny(
      i,
      'Music is switched off on this server. An admin can turn it on in `/setup` → Music.',
    );
  const mod = await loadPlayer();
  if (!mod)
    return deny(i, "Music couldn't start on this bot. The host can find the reason in its log.");
  return mod;
}

/** The player, if something is playing and the member is listening to it. */
export async function listening(
  i: Ix,
  opts: { needPlaying?: boolean } = {},
): Promise<GuildMusic | null> {
  const mod = await ready(i);
  if (!mod) return null;
  const music = mod.getPlayer(i.guildId);
  if (!music || (opts.needPlaying !== false && !music.current))
    return deny(i, "Nothing's playing. Start something with `/play`.");
  if (i.member.voice.channelId !== music.channelId)
    return deny(i, `Join <#${music.channelId}> to control the music.`);
  return music;
}

/**
 * Without a DJ role set (/setup → Music), anyone listening can control
 * playback. With one, it takes that role, moderator rights, or having
 * queued the song in question. Being alone with the bot also counts.
 */
export async function canControl(
  member: GuildMember,
  music: GuildMusic,
  trackOwnerId: string | null,
): Promise<boolean> {
  const cfg = await prisma.guildConfig.findUnique({
    where: { id: member.guild.id },
    select: { musicDjRoleId: true },
  });
  if (!cfg?.musicDjRoleId) return true;
  if (trackOwnerId === member.id) return true;
  if (member.roles.cache.has(cfg.musicDjRoleId)) return true;
  const channel = member.voice.channel;
  if (
    channel &&
    music.channelId === channel.id &&
    channel.members.filter((m) => !m.user.bot).size === 1
  )
    return true;
  return memberHasPermission(member, 'moderation', PermissionFlagsBits.ModerateMembers);
}

export const DJ_ONLY = 'Only the DJ role, a moderator, or whoever queued this song can do that.';

const PAGE = 10;

export function queueEmbed(
  music: GuildMusic,
  page: number,
): { embed: EmbedBuilder; pages: number } {
  const pages = Math.max(1, Math.ceil(music.queue.length / PAGE));
  const p = Math.min(Math.max(1, page), pages);
  const line = (t: Track, n: number) =>
    `\`${n}.\` ${t.url ? `[${esc(t.title).slice(0, 70)}](${t.url})` : esc(t.title).slice(0, 70)}${t.artist ? ` — ${esc(t.artist).slice(0, 30)}` : ''} \`${t.live ? 'LIVE' : formatDuration(t.durationSec)}\` · ${esc(t.requestedByName).slice(0, 32)}`;
  const lines = music.queue
    .slice((p - 1) * PAGE, p * PAGE)
    .map((t, k) => line(t, (p - 1) * PAGE + k + 1));
  const cur = music.current;
  const embed = new EmbedBuilder()
    .setColor(0x1db954)
    .setTitle('🎶 Queue')
    .setDescription(
      (cur
        ? `**Now:** ${esc(cur.title).slice(0, 90)} \`${formatDuration(music.position)} / ${cur.live ? 'LIVE' : formatDuration(cur.durationSec)}\`\n\n`
        : '') +
        (lines.length
          ? lines.join('\n')
          : music.autoplay
            ? 'Nothing queued. Autoplay will pick related songs.'
            : 'Nothing queued after this one.'),
    )
    .setFooter({
      text: `Page ${p}/${pages} · ${music.queue.length} songs · ${formatDuration(music.queueSeconds)} total · loop: ${music.loop}${music.autoplay ? ' · autoplay' : ''}${music.stay ? ' · 24/7' : ''}`,
    });
  return { embed, pages };
}

/** Titles come from YouTube/Spotify: keep them from breaking markdown links. */
function esc(s: string): string {
  return s.replace(/[[\]()*_`~|\\]/g, (c) => `\\${c}`);
}

/** The now-playing card's buttons: music:pause|skip|stop|loop|shuffle. */
export async function handleMusicButton(i: ButtonInteraction<'cached'>): Promise<void> {
  const action = i.customId.split(':')[1];
  const music = await listening(i);
  if (!music) return;
  const current = music.current!;
  const reply = (content: string) =>
    i.reply({ content, ephemeral: true, allowedMentions: { parse: [] } });

  switch (action) {
    case 'pause':
      if (music.paused) music.resume();
      else music.pause();
      await i.deferUpdate(); // the card itself shows the new state
      return;
    case 'skip':
      if (!(await canControl(i.member, music, current.requestedById)))
        return void (await reply(DJ_ONLY));
      music.skip();
      await i.reply({
        content: `⏭️ ${i.member.displayName} skipped **${current.title}**.`,
        allowedMentions: { parse: [] },
      });
      return;
    case 'stop':
      if (!(await canControl(i.member, music, null))) return void (await reply(DJ_ONLY));
      music.destroy();
      await i.reply({
        content: `⏹️ ${i.member.displayName} stopped the music.`,
        allowedMentions: { parse: [] },
      });
      return;
    case 'loop':
      if (!(await canControl(i.member, music, null))) return void (await reply(DJ_ONLY));
      music.setLoop(NEXT_LOOP[music.loop]);
      await i.deferUpdate();
      return;
    case 'shuffle':
      if (!(await canControl(i.member, music, null))) return void (await reply(DJ_ONLY));
      if (music.queue.length < 2)
        return void (await reply('Not enough songs in the queue to shuffle.'));
      music.shuffle();
      await music.refreshNowPlaying();
      await i.reply({
        content: `🔀 ${i.member.displayName} shuffled the queue.`,
        allowedMentions: { parse: [] },
      });
      return;
    default:
      await i.deferUpdate();
  }
}

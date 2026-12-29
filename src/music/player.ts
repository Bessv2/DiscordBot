// Only ever loaded through a dynamic import (src/music/load.ts) the first
// time someone uses music, so a bot where nobody plays music never loads
// @discordjs/voice or starts a single ffmpeg process.
//
// Per server: one voice connection, one queue, and while a song plays one
// ffmpeg process that reads the song's media address (looked up by yt-dlp
// just before) and turns it into Ogg/Opus, which is what Discord voice
// carries, so no Opus encoder runs in Node. Seeking and volume restart
// ffmpeg at the current position.
import { ChildProcess, spawn } from 'node:child_process';
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  Guild,
  Message,
  MessageActionRowComponentBuilder,
  SendableChannels,
  VoiceBasedChannel,
} from 'discord.js';
import {
  AudioPlayer,
  AudioPlayerStatus,
  AudioResource,
  StreamType,
  VoiceConnection,
  VoiceConnectionStatus,
  createAudioPlayer,
  createAudioResource,
  entersState,
  joinVoiceChannel,
} from '@discordjs/voice';
import { logger } from '../lib/logger';
import {
  LoopMode,
  StreamInfo,
  Track,
  UserFacingError,
  formatDuration,
  progressBar,
} from './resolve';
import {
  canPlayElsewhere,
  findOnSoundCloud,
  relatedTracks,
  resolveStream,
  ytDlpArgs,
} from './sources';
import { ffmpegArgs, ffmpegPipeArgs } from './ffmpeg';
import { PassThrough, Readable } from 'node:stream';

export const MAX_QUEUE = 1000;
const IDLE_LEAVE_MS = 5 * 60_000; // queue empty this long → leave voice (unless 24/7)
const ALONE_CHECK_MS = 30_000; // nobody else in the channel for 2 checks → leave (unless 24/7)
const STREAM_REUSE_MS = 60 * 60_000; // media addresses last hours; re-ask after one
const MAX_FAILS_IN_A_ROW = 5;
const HISTORY = 50;

export const MISSING_BINARIES_FIX =
  'Music needs ffmpeg and yt-dlp. The Docker image includes both: pull the latest image (`docker compose pull && docker compose up -d`). ' +
  'Without Docker, install ffmpeg and yt-dlp so both are on the PATH, or set ENABLE_MUSIC=false to hide music.';

export class GuildMusic {
  readonly queue: Track[] = [];
  current: Track | null = null;
  loop: LoopMode = 'off';
  volume = 100;
  autoplay = false;
  /** 24/7: stay in the channel when the queue ends or everyone leaves. */
  stay = false;

  private readonly player: AudioPlayer;
  private procs: ChildProcess[] = [];
  private resource: AudioResource<Track> | null = null;
  private stream: { info: StreamInfo; at: number } | null = null;
  private startOffset = 0;
  private loading = false;
  /** Bumped on every start/skip/stop, so a slow lookup can tell it's been overtaken. */
  private token = 0;
  private skipping = false;
  private failed = false;
  private failsInARow = 0;
  private readonly history: string[] = [];
  private idleTimer: NodeJS.Timeout | null = null;
  private readonly aloneTimer: NodeJS.Timeout;
  private aloneStrikes = 0;
  private nowPlaying: Message | null = null;
  private destroyed = false;

  constructor(
    readonly guild: Guild,
    readonly connection: VoiceConnection,
    public textChannel: SendableChannels,
  ) {
    this.player = createAudioPlayer();
    connection.subscribe(this.player);

    this.player.on(AudioPlayerStatus.Idle, () => {
      this.killProcs();
      this.resource = null;
      void this.advance();
    });
    this.player.on('error', (err) => {
      this.failed = true;
      logger.warn(
        `Music: playback error in guild ${guild.id} on "${this.current?.title}": ${err.message}`,
      );
    });

    connection.on(VoiceConnectionStatus.Disconnected, () => {
      // A move between channels shows up as a brief disconnect; a kick
      // stays disconnected. Give it a few seconds to tell them apart.
      Promise.race([
        entersState(connection, VoiceConnectionStatus.Signalling, 5_000),
        entersState(connection, VoiceConnectionStatus.Connecting, 5_000),
      ]).catch(() => this.destroy());
    });

    this.aloneTimer = setInterval(() => this.checkAlone(), ALONE_CHECK_MS);
  }

  get channelId(): string | null {
    return this.connection.joinConfig.channelId;
  }

  get paused(): boolean {
    return this.player.state.status === AudioPlayerStatus.Paused;
  }

  /** Seconds into the current song. */
  get position(): number {
    return this.startOffset + Math.floor((this.resource?.playbackDuration ?? 0) / 1000);
  }

  /** Total length of what's queued (songs with a known length). */
  get queueSeconds(): number {
    return this.queue.reduce((s, t) => s + (t.durationSec ?? 0), 0);
  }

  /** Adds songs at the end, or right after the current one with `next`. Returns how many fit. */
  enqueue(tracks: Track[], next = false): number {
    const room = Math.max(MAX_QUEUE - this.queue.length, 0);
    const added = tracks.slice(0, room);
    if (next) this.queue.unshift(...added);
    else this.queue.push(...added);
    this.clearIdle();
    if (!this.current && !this.loading) void this.advance();
    return added.length;
  }

  skip(): void {
    this.skipping = true;
    if (this.loading || !this.resource) {
      // Still looking the song up: drop it and move on.
      this.token++;
      this.loading = false;
      void this.advance();
      return;
    }
    // Stopping fires Idle, which moves on to the next song.
    this.player.stop(true);
  }

  pause(): boolean {
    const ok = this.player.pause();
    if (ok) void this.refreshNowPlaying();
    return ok;
  }

  resume(): boolean {
    const ok = this.player.unpause();
    if (ok) void this.refreshNowPlaying();
    return ok;
  }

  shuffle(): void {
    for (let i = this.queue.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [this.queue[i], this.queue[j]] = [this.queue[j]!, this.queue[i]!];
    }
  }

  setLoop(mode: LoopMode): void {
    this.loop = mode;
    void this.refreshNowPlaying();
  }

  /** Jumps within the current song. */
  async seek(seconds: number): Promise<void> {
    const t = this.current;
    if (!t || !this.resource) throw new UserFacingError("Nothing's playing.");
    if (t.live) throw new UserFacingError("You can't seek in a live stream.");
    if (t.durationSec !== null && seconds >= t.durationSec)
      throw new UserFacingError(`That's past the end (${formatDuration(t.durationSec)}).`);
    await this.start(t, Math.max(0, seconds));
  }

  /** 1-200%. Takes effect by restarting the song where it is, so there's a short gap. */
  async setVolume(percent: number): Promise<void> {
    this.volume = Math.min(200, Math.max(1, Math.round(percent)));
    if (this.current && this.resource && !this.current.live)
      await this.start(this.current, this.position);
    else if (this.current?.live) await this.start(this.current, 0);
    void this.refreshNowPlaying();
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.token++;
    this.queue.length = 0;
    this.current = null;
    clearInterval(this.aloneTimer);
    this.clearIdle();
    this.player.stop(true);
    this.killProcs();
    void this.retireNowPlaying('⏹️ Stopped.');
    if (this.connection.state.status !== VoiceConnectionStatus.Destroyed) this.connection.destroy();
    players.delete(this.guild.id);
  }

  // ── internals ──────────────────────────────────────────────────────────

  /** Picks what plays next after a song ends, is skipped or fails. */
  private async advance(): Promise<void> {
    if (this.destroyed) return;
    const finished = this.current;
    const skipped = this.skipping;
    const failed = this.failed;
    this.skipping = false;
    this.failed = false;

    if (finished && !skipped && !failed && this.loop === 'track') {
      await this.start(finished, 0);
      return;
    }
    if (finished && this.loop === 'queue' && !failed) this.queue.push(finished);

    let next = this.queue.shift() ?? null;
    if (!next && this.autoplay && finished?.url && finished.source === 'youtube') {
      const related = await relatedTracks(finished.url, new Set(this.history)).catch((err) => {
        logger.debug(`Music: autoplay lookup failed: ${(err as Error).message}`);
        return [];
      });
      if (this.destroyed) return;
      if (related.length) {
        this.queue.push(
          ...related.map((r) => ({
            ...r,
            requestedById: this.guild.client.user.id,
            requestedByName: 'Autoplay',
          })),
        );
        next = this.queue.shift() ?? null;
      }
    }

    if (!next) {
      this.current = null;
      this.stream = null;
      await this.retireNowPlaying('✅ Queue finished. Add more with `/play`.');
      this.scheduleIdleLeave();
      return;
    }
    this.stream = null;
    await this.start(next, 0);
  }

  /** Plays `track` from `startSec`. Used for new songs, seeking, volume changes and looping. */
  private async start(track: Track, startSec: number): Promise<void> {
    const token = ++this.token;
    const isNewSong = this.current !== track || startSec === 0;
    this.current = track;
    this.loading = true;
    try {
      if (!this.stream || Date.now() - this.stream.at > STREAM_REUSE_MS) {
        this.stream = { info: await resolveStream(track), at: Date.now() };
      }
    } catch (err) {
      if (token !== this.token || this.destroyed) return;
      this.loading = false;
      this.stream = null;
      const msg =
        err instanceof UserFacingError
          ? err.message
          : (err as NodeJS.ErrnoException).code === 'ENOENT'
            ? "music isn't fully installed on this bot"
            : "couldn't load it";
      if ((err as NodeJS.ErrnoException).code === 'ENOENT')
        logger.error('Music: yt-dlp was not found.', MISSING_BINARIES_FIX);
      else if (!(err instanceof UserFacingError))
        logger.warn(`Music: lookup failed for "${track.title}": ${(err as Error).message}`);
      await this.say(`⚠️ Skipping **${track.title}**: ${msg.replace(/\.$/, '')}.`);
      if (++this.failsInARow >= MAX_FAILS_IN_A_ROW) {
        await this.say(
          `⚠️ ${MAX_FAILS_IN_A_ROW} songs in a row failed to load, so I stopped. Try again in a bit.`,
        );
        this.destroy();
        return;
      }
      this.failed = true;
      void this.advance();
      return;
    }
    if (token !== this.token || this.destroyed) return;

    const info = this.stream.info;
    if (track.durationSec === null && info.durationSec !== null)
      track.durationSec = Math.round(info.durationSec);
    let audio = await this.openAudio(track, info, startSec);
    if (!audio && canPlayElsewhere(track) && token === this.token && !this.destroyed) {
      // YouTube gave an address but refused the audio itself (403, common on
      // VPS addresses): a searched or Spotify/Deezer song can come from SoundCloud.
      const alt = await findOnSoundCloud(track).catch(() => null);
      if (alt && token === this.token && !this.destroyed) {
        this.stream = { info: alt, at: Date.now() };
        audio = await this.openAudio(track, alt, startSec);
      }
    }
    if (token !== this.token || this.destroyed) {
      for (const p of audio?.procs ?? []) p.kill('SIGKILL');
      return;
    }
    if (!audio) {
      this.loading = false;
      this.stream = null;
      await this.say(`⚠️ Skipping **${track.title}**: couldn't play it.`);
      this.failed = true;
      if (++this.failsInARow >= MAX_FAILS_IN_A_ROW) {
        await this.say(
          `⚠️ ${MAX_FAILS_IN_A_ROW} songs in a row failed, so I stopped. Try again in a bit.`,
        );
        this.destroy();
        return;
      }
      void this.advance();
      return;
    }

    // Replacing the resource doesn't fire Idle, so the old ffmpeg is cleaned up here.
    const old = this.procs;
    this.procs = audio.procs;
    this.resource = createAudioResource(audio.out, {
      inputType: StreamType.OggOpus,
      metadata: track,
    });
    this.startOffset = startSec;
    this.player.play(this.resource);
    for (const p of old) if (p.exitCode === null) p.kill('SIGKILL');
    this.loading = false;
    this.failsInARow = 0;

    if (isNewSong) {
      if (track.url) {
        this.history.unshift(track.url);
        this.history.length = Math.min(this.history.length, HISTORY);
      }
      await this.postNowPlaying();
    }
  }

  /**
   * Starts ffmpeg and waits for its first audio, so a stream that can't be
   * opened is caught here instead of playing as silence. Reading the media
   * address directly is fastest; if that fails, yt-dlp downloads it instead.
   */
  private async openAudio(
    track: Track,
    info: StreamInfo,
    startSec: number,
  ): Promise<{ procs: ChildProcess[]; out: Readable } | null> {
    const direct = spawn('ffmpeg', ffmpegArgs(info, startSec, this.volume), {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const directErr = watch(direct, track.title);
    const directOut = await firstAudio(direct);
    if (directOut) return { procs: [direct], out: directOut };
    direct.kill('SIGKILL');
    if (!track.url) return null;
    logger.debug(
      `Music: direct stream failed for "${track.title}" (${directErr()}), trying via yt-dlp`,
    );

    const dl = spawn(
      'yt-dlp',
      [...ytDlpArgs(), '-f', 'bestaudio/best', '-q', '--no-playlist', '-o', '-', '--', track.url],
      {
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );
    const ff = spawn('ffmpeg', ffmpegPipeArgs(startSec, this.volume), {
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    dl.stdout.pipe(ff.stdin);
    ff.stdin.on('error', () => undefined); // ffmpeg killed mid-song (skip, seek)
    dl.stdout.on('error', () => undefined);
    dl.on('error', () => undefined);
    const dlErr = watch(dl, track.title);
    watch(ff, track.title);
    const pipedOut = await firstAudio(ff);
    if (pipedOut) return { procs: [dl, ff], out: pipedOut };
    dl.kill('SIGKILL');
    ff.kill('SIGKILL');
    logger.warn(`Music: could not play "${track.title}": ${dlErr() || directErr() || 'no audio'}`);
    return null;
  }

  /** 24/7 mode on or off. */
  setStay(on: boolean): void {
    this.stay = on;
    if (on) this.clearIdle();
    else if (!this.current && !this.loading) this.scheduleIdleLeave();
    void this.refreshNowPlaying();
  }

  private scheduleIdleLeave(): void {
    this.clearIdle();
    if (this.stay) return;
    this.idleTimer = setTimeout(() => {
      void this.say('👋 Nothing was playing for a while, so I left the voice channel.');
      this.destroy();
    }, IDLE_LEAVE_MS);
  }

  private clearIdle(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = null;
  }

  private killProcs(): void {
    for (const p of this.procs) if (p.exitCode === null) p.kill('SIGKILL');
    this.procs = [];
  }

  private checkAlone(): void {
    if (this.stay) return;
    const channel = this.channelId
      ? (this.guild.channels.cache.get(this.channelId) as VoiceBasedChannel | undefined)
      : undefined;
    const humans = channel?.members.filter((m) => !m.user.bot).size ?? 0;
    this.aloneStrikes = humans === 0 ? this.aloneStrikes + 1 : 0;
    if (this.aloneStrikes >= 2) {
      void this.say('👋 Everyone left the voice channel, so I stopped the music.');
      this.destroy();
    }
  }

  // ── the now-playing card ───────────────────────────────────────────────

  nowPlayingEmbed(): EmbedBuilder {
    const t = this.current;
    const e = new EmbedBuilder().setColor(0x1db954);
    if (!t) return e.setDescription('Nothing is playing.');
    const title = t.artist ? `${t.title} — ${t.artist}` : t.title;
    e.setAuthor({ name: this.paused ? '⏸️ Paused' : '🎶 Now playing' })
      .setTitle(title.slice(0, 256))
      .setDescription(
        `${progressBar(this.position, t.live ? null : t.durationSec)}  \`${formatDuration(this.position)} / ${t.live ? 'LIVE' : formatDuration(t.durationSec)}\``,
      )
      .addFields(
        { name: 'Requested by', value: t.requestedByName.slice(0, 100), inline: true },
        {
          name: 'Up next',
          value: this.queue[0]
            ? this.queue[0].title.slice(0, 100)
            : this.autoplay
              ? 'Autoplay'
              : 'Nothing',
          inline: true,
        },
      )
      .setFooter({
        text: [
          `🔊 ${this.volume}%`,
          this.loop !== 'off' && `🔁 Loop: ${this.loop === 'track' ? 'this song' : 'queue'}`,
          this.autoplay && '♾️ Autoplay',
          this.stay && '📌 24/7',
          `${this.queue.length} in queue`,
        ]
          .filter(Boolean)
          .join(' · '),
      });
    if (t.url) e.setURL(t.url);
    return e;
  }

  controls(disabled = false): ActionRowBuilder<MessageActionRowComponentBuilder> {
    const b = (id: string, emoji: string, style = ButtonStyle.Secondary) =>
      new ButtonBuilder()
        .setCustomId(`music:${id}`)
        .setEmoji(emoji)
        .setStyle(style)
        .setDisabled(disabled);
    return new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(
      b(
        'pause',
        this.paused ? '▶️' : '⏸️',
        this.paused ? ButtonStyle.Success : ButtonStyle.Secondary,
      ),
      b('skip', '⏭️'),
      b('stop', '⏹️', ButtonStyle.Danger),
      b(
        'loop',
        this.loop === 'track' ? '🔂' : '🔁',
        this.loop === 'off' ? ButtonStyle.Secondary : ButtonStyle.Primary,
      ),
      b('shuffle', '🔀'),
    );
  }

  private async postNowPlaying(): Promise<void> {
    const previous = this.nowPlaying;
    this.nowPlaying = null;
    if (previous) await previous.delete().catch(() => undefined);
    // allowedMentions none: titles come from YouTube/Spotify and names from members.
    this.nowPlaying = await this.textChannel
      .send({
        embeds: [this.nowPlayingEmbed()],
        components: [this.controls()],
        allowedMentions: { parse: [] },
      })
      .catch(() => null);
  }

  async refreshNowPlaying(): Promise<void> {
    if (!this.nowPlaying || !this.current) return;
    await this.nowPlaying
      .edit({
        embeds: [this.nowPlayingEmbed()],
        components: [this.controls()],
        allowedMentions: { parse: [] },
      })
      .catch(() => undefined);
  }

  private async retireNowPlaying(text: string): Promise<void> {
    const msg = this.nowPlaying;
    this.nowPlaying = null;
    if (!msg) return;
    await msg
      .edit({
        embeds: [new EmbedBuilder().setColor(0x99aab5).setDescription(text)],
        components: [],
      })
      .catch(() => undefined);
  }

  private async say(text: string): Promise<void> {
    await this.textChannel
      .send({ content: text, allowedMentions: { parse: [] } })
      .catch(() => undefined);
  }
}

/** Keeps a process's last error line; logs an unexpected crash mid-song. */
function watch(proc: ChildProcess, title: string): () => string {
  let err = '';
  proc.stderr?.on('data', (d: Buffer) => (err = (err + d.toString()).slice(-1000)));
  proc.stdout?.on('error', () => undefined);
  proc.on('error', (e) => {
    err = e.message;
    if ((e as NodeJS.ErrnoException).code === 'ENOENT')
      logger.error(`Music: could not start ${proc.spawnfile}.`, MISSING_BINARIES_FIX);
  });
  // Don't listen for 'data' here: that would start the audio flowing before
  // the player reads it, and the start of the song would be lost.
  const started = Date.now();
  proc.on('close', (code) => {
    if (code && code !== 255 && proc.signalCode === null && Date.now() - started > 15_000)
      logger.warn(
        `Music: ${proc.spawnfile} stopped (code ${code}) during "${title}": ${last(err)}`,
      );
  });
  return () => last(err);
}

const last = (s: string) => s.trim().split('\n').pop()?.slice(0, 300) ?? '';

/**
 * Pipes the process's audio into a buffer and resolves once the first of it
 * arrives (or null if the process ends, or stalls 20 s, first). The pipe is
 * attached before anything else listens, so not a byte of the song is lost.
 */
function firstAudio(proc: ChildProcess): Promise<Readable | null> {
  const out = proc.stdout!;
  const buffered = new PassThrough({ highWaterMark: 1 << 20 });
  out.pipe(buffered);
  return new Promise((resolve) => {
    const done = (ok: boolean) => {
      clearTimeout(timer);
      out.off('data', onData);
      proc.off('close', onClose);
      resolve(ok ? buffered : null);
    };
    const onData = () => done(true);
    const onClose = () => done(false);
    const timer = setTimeout(() => done(false), 20_000);
    out.once('data', onData);
    proc.once('close', onClose);
  });
}

const players = new Map<string, GuildMusic>();

export function getPlayer(guildId: string): GuildMusic | undefined {
  return players.get(guildId);
}

export async function connect(
  guild: Guild,
  channel: VoiceBasedChannel,
  textChannel: SendableChannels,
): Promise<GuildMusic> {
  const existing = players.get(guild.id);
  if (existing) return existing;

  const connection = joinVoiceChannel({
    channelId: channel.id,
    guildId: guild.id,
    adapterCreator: guild.voiceAdapterCreator,
    selfDeaf: true, // the bot never listens; deafening tells Discord not to send it audio at all
  });
  try {
    await entersState(connection, VoiceConnectionStatus.Ready, 20_000);
  } catch (err) {
    connection.destroy();
    throw err;
  }
  const music = new GuildMusic(guild, connection, textChannel);
  players.set(guild.id, music);
  return music;
}

/** Called on shutdown so no ffmpeg children outlive the bot. */
export function destroyAll(): void {
  for (const p of [...players.values()]) p.destroy();
}

// The parts of music that reach out: yt-dlp for YouTube/SoundCloud, and
// Spotify's public embed pages and Deezer's public API for their track
// lists (no keys needed). Spotify and Deezer don't allow streaming their
// audio, so their songs are matched on YouTube when they come up to play.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { logger } from '../lib/logger';
import {
  ListKind,
  ResolveResult,
  StreamInfo,
  Track,
  TrackInfo,
  UserFacingError,
  classifyQuery,
  matchQuery,
  parseDeezer,
  parseSpotifyEmbed,
  parseStreamInfo,
  parseYtDlpJson,
  pickBestMatch,
  relatedMixUrl,
} from './resolve';

const RESOLVE_TIMEOUT_MS = 30_000;
const HTTP_TIMEOUT_MS = 15_000;
const MAX_HTTP_BYTES = 5 * 1024 * 1024;

/** Common yt-dlp flags. Node is already installed, so it runs YouTube's JS challenges. */
export const YTDLP_BASE_ARGS = ['--js-runtimes', 'node', '--no-warnings', '--ignore-config'];

/**
 * Optional: a cookies.txt from a (throwaway) YouTube account, for hosts
 * whose server YouTube keeps asking to "confirm you're not a bot" (common
 * on VPS and cloud addresses). Never needed on a home connection.
 */
export const COOKIES_FILE = path.resolve(__dirname, '..', '..', 'data', 'youtube-cookies.txt');

export function ytDlpArgs(): string[] {
  return fs.existsSync(COOKIES_FILE)
    ? [...ytDlpArgs(), '--cookies', COOKIES_FILE]
    : YTDLP_BASE_ARGS;
}

/** YouTube refused this server for now ("Sign in to confirm you're not a bot"). */
export class BotCheckError extends UserFacingError {
  constructor() {
    super(
      "YouTube is asking this bot to prove it isn't a bot right now, so YouTube songs may fail for a while",
    );
  }
}
/** This one video/song can't be played (private, removed, blocked in this country). */
class UnavailableError extends UserFacingError {}

export const BOT_CHECK_FIX =
  "YouTube is rate-limiting this server's address (common on VPS/cloud hosts). It usually clears by itself within an hour. " +
  'For a lasting fix, export cookies from a throwaway YouTube account in Netscape cookies.txt format and save the file as data/youtube-cookies.txt. ' +
  'Spotify/Deezer songs fall back to SoundCloud meanwhile.';

export async function resolveQuery(
  input: string,
  searchOn: 'youtube' | 'soundcloud' = 'youtube',
): Promise<ResolveResult> {
  const q = classifyQuery(input, searchOn);
  switch (q.kind) {
    case 'rejected':
      throw new UserFacingError(q.reason);
    case 'search': {
      const prefix = q.source === 'soundcloud' ? 'scsearch1:' : 'ytsearch1:';
      const out = await runYtDlp([
        ...YTDLP_BASE_ARGS,
        '-J',
        '--flat-playlist',
        '--',
        prefix + q.term,
      ]);
      return parseYtDlpJson(out, q.source);
    }
    case 'url': {
      const out = await runYtDlp([...ytDlpArgs(), '-J', '--flat-playlist', '--', q.url]);
      return parseYtDlpJson(out, q.source);
    }
    case 'spotify':
    case 'deezer': {
      const list =
        q.kind === 'spotify'
          ? parseSpotifyEmbed(await getText(`https://open.spotify.com/embed/${q.type}/${q.id}`))
          : parseDeezer(JSON.parse(await getText(`https://api.deezer.com/${q.type}/${q.id}`)));
      if (!list.tracks.length)
        throw new UserFacingError(
          `That ${label(q.type)} is empty, private, or not available here.`,
        );
      return {
        tracks: list.tracks,
        playlistTitle: q.type === 'track' ? null : list.title,
        skipped: 0,
      };
    }
  }
}

const label = (t: ListKind) => (t === 'track' ? 'song' : t);

/**
 * The direct media address of a track, for ffmpeg. Asked for right before
 * playing, since it expires. Spotify/Deezer songs are matched here: the
 * best few YouTube uploads in order, then SoundCloud if YouTube refuses.
 */
export async function resolveStream(track: Track): Promise<StreamInfo> {
  let sites: ('youtube' | 'soundcloud')[] = ['youtube', 'soundcloud'];
  if (track.url) {
    try {
      return await streamFor(track.url);
    } catch (err) {
      if (!(err instanceof BotCheckError) || !canPlayElsewhere(track)) throw err;
      sites = ['soundcloud'];
    }
  }

  return matchAndStream(track, sites);
}

/** A song that was searched for or matched (not a link someone pasted) can come from SoundCloud instead. */
export function canPlayElsewhere(track: Track): boolean {
  const replaceable = track.searched || track.source === 'spotify' || track.source === 'deezer';
  return Boolean(replaceable && !track.url?.includes('soundcloud.com'));
}

/** Used when YouTube gave an address but then refused the audio (403): find the song on SoundCloud. */
export function findOnSoundCloud(track: Track): Promise<StreamInfo> {
  return matchAndStream(track, ['soundcloud']);
}

async function matchAndStream(
  track: Track,
  sites: ('youtube' | 'soundcloud')[],
): Promise<StreamInfo> {
  const want = { title: track.title, durationSec: track.durationSec };
  let lastErr: unknown = null;
  for (const site of sites) {
    let candidates: TrackInfo[];
    try {
      const out = await runYtDlp([
        ...ytDlpArgs(),
        '-J',
        '--flat-playlist',
        '--',
        `${site === 'youtube' ? 'ytsearch5' : 'scsearch8'}:${matchQuery(track)}`,
      ]);
      // Many label songs on SoundCloud are DRM-locked previews, so look further there.
      candidates = rankMatches(parseYtDlpJson(out, site).tracks, want).slice(
        0,
        site === 'soundcloud' ? 5 : 3,
      );
    } catch (err) {
      lastErr = err;
      continue;
    }
    for (const c of candidates) {
      try {
        const info = await streamFor(c.url!);
        track.url = c.url;
        track.durationSec ??= c.durationSec;
        return info;
      } catch (err) {
        lastErr = err;
        if (err instanceof BotCheckError) break; // no use trying more YouTube uploads
        if (!(err instanceof UnavailableError)) throw err;
      }
    }
  }
  if (lastErr instanceof UserFacingError && !(lastErr instanceof UnavailableError)) throw lastErr;
  throw new UserFacingError(`couldn't find a playable copy of **${track.title}**`);
}

/** Search results ordered best-first by pickBestMatch's rules. */
function rankMatches(
  results: TrackInfo[],
  want: { title: string; durationSec: number | null },
): TrackInfo[] {
  const ranked: TrackInfo[] = [];
  const left = [...results];
  for (let best = pickBestMatch(left, want); best; best = pickBestMatch(left, want)) {
    ranked.push(best);
    left.splice(left.indexOf(best), 1);
  }
  return ranked;
}

function streamFor(url: string): Promise<StreamInfo> {
  return runYtDlp([...ytDlpArgs(), '-f', 'bestaudio/best', '-J', '--no-playlist', '--', url]).then(
    parseStreamInfo,
  );
}

/** Autoplay: a few songs from YouTube's own mix for the last song, skipping ones already played. */
export async function relatedTracks(
  seedUrl: string,
  exclude: Set<string>,
  count = 5,
): Promise<TrackInfo[]> {
  const mix = relatedMixUrl(seedUrl);
  if (!mix) return [];
  const out = await runYtDlp([
    ...YTDLP_BASE_ARGS,
    '-J',
    '--flat-playlist',
    '--playlist-items',
    '2-25',
    '--',
    mix,
  ]);
  return parseYtDlpJson(out)
    .tracks.filter(
      (t) => t.url && !exclude.has(t.url) && !t.live && (t.durationSec ?? 0) <= 15 * 60,
    )
    .slice(0, count);
}

function runYtDlp(args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const proc = spawn('yt-dlp', args, { stdio: ['ignore', 'pipe', 'pipe'] });
    const chunks: Buffer[] = [];
    let err = '';
    const timer = setTimeout(() => proc.kill('SIGKILL'), RESOLVE_TIMEOUT_MS);
    proc.stdout.on('data', (d: Buffer) => chunks.push(d));
    proc.stderr.on('data', (d: Buffer) => (err = (err + d.toString()).slice(-2000)));
    proc.on('error', (e) => {
      clearTimeout(timer);
      reject(e);
    });
    proc.on('close', (code) => {
      clearTimeout(timer);
      const out = Buffer.concat(chunks).toString();
      if (code === 0 && out) return resolve(out);
      reject(ytDlpError(code, err));
    });
  });
}

/** Turns yt-dlp's error text into something to show members (and the host's fix, once). */
function ytDlpError(code: number | null, stderr: string): Error {
  const line =
    stderr
      .trim()
      .split('\n')
      .filter((l) => l.startsWith('ERROR'))
      .pop() ??
    stderr.trim().split('\n').pop() ??
    '';
  if (/confirm you.re not a bot/i.test(line)) {
    warnBotCheck();
    return new BotCheckError();
  }
  if (/confirm your age|age.restricted|inappropriate for some users/i.test(line))
    return new UnavailableError("it's age-restricted on YouTube");
  if (
    /private video|video unavailable|not available|has been removed|does not exist|HTTP Error 404|members-only|in your country|DRM protected|geo.?restrict/i.test(
      line,
    )
  )
    return new UnavailableError("it's private, removed, or blocked where this bot runs");
  return new Error(`yt-dlp exited with code ${code}: ${line.slice(0, 300)}`);
}

let lastBotCheckWarn = 0;
function warnBotCheck(): void {
  if (Date.now() - lastBotCheckWarn < 30 * 60_000) return;
  lastBotCheckWarn = Date.now();
  logger.warn('Music: YouTube answered "Sign in to confirm you\'re not a bot".', BOT_CHECK_FIX);
}

/** GET from Spotify/Deezer. The address is always built from a validated ID, never typed in. */
async function getText(url: string): Promise<string> {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; self-hosted Discord bot)',
      'Accept-Language': 'en',
    },
    redirect: 'follow',
  });
  if (res.status === 404) throw new UserFacingError("That link doesn't exist, or it's private.");
  if (!res.ok) throw new Error(`${new URL(url).hostname} answered ${res.status}`);
  const text = await res.text();
  if (text.length > MAX_HTTP_BYTES) throw new Error('answer too large');
  return text;
}

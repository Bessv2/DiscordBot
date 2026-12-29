// Pure parts of music: what a /play query is, and turning what yt-dlp,
// Spotify and Deezer return into tracks. No network or Discord here, so
// all of it is unit tested (tests/music.test.ts). The calls that fetch
// things live in sources.ts.

export type Source = 'youtube' | 'soundcloud' | 'spotify' | 'deezer';

export interface Track {
  title: string;
  /** A YouTube/SoundCloud page. Null until a Spotify/Deezer track is matched on YouTube at play time. */
  url: string | null;
  /** For Spotify/Deezer tracks: who made it, used to find it on YouTube. */
  artist: string | null;
  durationSec: number | null;
  live: boolean;
  source: Source;
  /** Came from a typed search, so another site's copy is just as good if YouTube refuses. */
  searched?: boolean;
  requestedById: string;
  requestedByName: string;
}

export type TrackInfo = Omit<Track, 'requestedById' | 'requestedByName'>;

export const MAX_PLAYLIST_TRACKS = 500;
/** Skips the odd 24-hour "loop" upload; long mixes and live radio are fine. */
export const MAX_TRACK_SECONDS = 12 * 60 * 60;

// Only these sites are ever fetched as links. Any other text is a search.
// That keeps yt-dlp from being pointed at arbitrary URLs, including
// addresses on the host's own network.
const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
]);
const SOUNDCLOUD_HOSTS = new Set(['soundcloud.com', 'www.soundcloud.com', 'm.soundcloud.com']);
const SPOTIFY_HOSTS = new Set(['open.spotify.com', 'play.spotify.com']);
const DEEZER_HOSTS = new Set(['deezer.com', 'www.deezer.com']);
const SHORT_LINK_HOSTS = new Set([
  'spotify.link',
  'spotify.app.link',
  'link.deezer.com',
  'deezer.page.link',
  'on.soundcloud.com',
]);

export type ListKind = 'track' | 'album' | 'playlist';

export type QueryKind =
  | { kind: 'url'; url: string; source: 'youtube' | 'soundcloud' }
  | { kind: 'spotify'; type: ListKind; id: string }
  | { kind: 'deezer'; type: ListKind; id: string }
  | { kind: 'search'; term: string; source: 'youtube' | 'soundcloud' }
  | { kind: 'rejected'; reason: string };

const SUPPORTED =
  'Links from YouTube, YouTube Music, SoundCloud, Spotify and Deezer work. Or type a song name to search.';

export function classifyQuery(
  input: string,
  searchOn: 'youtube' | 'soundcloud' = 'youtube',
): QueryKind {
  const text = input.trim();
  if (!text) return { kind: 'rejected', reason: 'Give a link or something to search for.' };

  const uri = /^spotify:(track|album|playlist):([A-Za-z0-9]{22})$/.exec(text);
  if (uri) return { kind: 'spotify', type: uri[1] as ListKind, id: uri[2]! };

  if (!/^https?:\/\//i.test(text))
    return { kind: 'search', term: text.slice(0, 200), source: searchOn };

  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return { kind: 'rejected', reason: "That link doesn't look valid." };
  }
  const host = url.hostname.toLowerCase();
  if (YOUTUBE_HOSTS.has(host)) return { kind: 'url', url: text, source: 'youtube' };
  if (SOUNDCLOUD_HOSTS.has(host)) return { kind: 'url', url: text, source: 'soundcloud' };
  if (SPOTIFY_HOSTS.has(host)) {
    // open.spotify.com/track/ID, also with a language part: /intl-de/track/ID
    const m = /^\/(?:intl-[a-z-]+\/)?(track|album|playlist)\/([A-Za-z0-9]{22})(?:\/|$)/.exec(
      url.pathname,
    );
    return m
      ? { kind: 'spotify', type: m[1] as ListKind, id: m[2]! }
      : {
          kind: 'rejected',
          reason:
            "Spotify links to a song, album or playlist work. Artist pages and podcasts don't.",
        };
  }
  if (DEEZER_HOSTS.has(host)) {
    const m = /^\/(?:[a-z]{2}\/)?(track|album|playlist)\/(\d{1,15})(?:\/|$)/.exec(url.pathname);
    return m
      ? { kind: 'deezer', type: m[1] as ListKind, id: m[2]! }
      : { kind: 'rejected', reason: 'Deezer links to a song, album or playlist work.' };
  }
  if (SHORT_LINK_HOSTS.has(host))
    return {
      kind: 'rejected',
      reason:
        "Short share links can't be opened. Open it in your browser and paste the full address, or type the song name.",
    };
  return { kind: 'rejected', reason: `That site isn't supported. ${SUPPORTED}` };
}

// ── yt-dlp ──────────────────────────────────────────────────────────────

interface YtDlpEntry {
  _type?: string;
  id?: string;
  title?: string;
  url?: string;
  webpage_url?: string;
  duration?: number | null;
  is_live?: boolean;
  live_status?: string;
  uploader?: string;
  channel?: string;
  ie_key?: string;
  extractor_key?: string;
  entries?: YtDlpEntry[];
}

export interface ResolveResult {
  tracks: TrackInfo[];
  playlistTitle: string | null;
  skipped: number;
}

function entryUrl(e: YtDlpEntry, source: 'youtube' | 'soundcloud'): string | null {
  if (e.webpage_url?.startsWith('https://')) return e.webpage_url;
  if (source === 'youtube' && e.id && /^[\w-]{11}$/.test(e.id))
    return `https://www.youtube.com/watch?v=${e.id}`;
  if (e.url?.startsWith('https://')) return e.url;
  return null;
}

/** Turns `yt-dlp -J --flat-playlist` output into tracks. */
export function parseYtDlpJson(
  json: string,
  source: 'youtube' | 'soundcloud' = 'youtube',
): ResolveResult {
  const data = JSON.parse(json) as YtDlpEntry;
  const isPlaylist = data._type === 'playlist' && Array.isArray(data.entries);
  const entries = isPlaylist ? data.entries! : [data];
  // A search ("ytsearch1:") also comes back as a playlist, but it isn't one to the user.
  const isSearch = /search/i.test(data.extractor_key ?? '') || / /.test(data.id ?? '');
  const tracks: TrackInfo[] = [];
  let skipped = 0;
  for (const e of entries) {
    const url = entryUrl(e, source);
    const live = e.is_live === true || e.live_status === 'is_live';
    const tooLong = typeof e.duration === 'number' && e.duration > MAX_TRACK_SECONDS;
    const upcoming = e.live_status === 'is_upcoming';
    if (
      !url ||
      tooLong ||
      upcoming ||
      !e.title ||
      e.title === '[Private video]' ||
      e.title === '[Deleted video]' ||
      tracks.length >= MAX_PLAYLIST_TRACKS
    ) {
      skipped++;
      continue;
    }
    tracks.push({
      title: e.title,
      url,
      artist: null,
      durationSec: typeof e.duration === 'number' && !live ? Math.round(e.duration) : null,
      live,
      source,
      ...(isSearch ? { searched: true } : {}),
    });
  }
  const playlistTitle =
    isPlaylist && !isSearch && entries.length > 1 ? (data.title ?? 'playlist') : null;
  return { tracks, playlistTitle, skipped };
}

export interface StreamInfo {
  url: string;
  /** Headers yt-dlp says the media server expects (User-Agent etc.), for ffmpeg. */
  headers: Record<string, string>;
  /** HLS playlists (SoundCloud, live streams) need seeking done after opening. */
  hls: boolean;
  live: boolean;
  durationSec: number | null;
  title: string | null;
}

/** Reads `yt-dlp -J -f bestaudio --no-playlist URL`: the direct media address ffmpeg can open. */
export function parseStreamInfo(json: string): StreamInfo {
  const d = JSON.parse(json) as {
    url?: string;
    protocol?: string;
    http_headers?: Record<string, unknown>;
    duration?: number | null;
    is_live?: boolean;
    live_status?: string;
    title?: string;
    requested_formats?: {
      url?: string;
      protocol?: string;
      http_headers?: Record<string, unknown>;
    }[];
  };
  // A format pair (video+audio) only happens if "bestaudio" isn't available; take the audio half.
  const f = d.url ? d : (d.requested_formats?.find((x) => x.url) ?? {});
  if (!f.url || !/^https:\/\//.test(f.url)) throw new Error('yt-dlp returned no playable address');
  const headers: Record<string, string> = {};
  for (const [k, v] of Object.entries(f.http_headers ?? d.http_headers ?? {})) {
    // Header names/values end up on ffmpeg's command line: keep them to plain, single-line text.
    if (typeof v === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(k) && !/[\r\n]/.test(v))
      headers[k] = v.slice(0, 500);
  }
  const live = d.is_live === true || d.live_status === 'is_live';
  return {
    url: f.url,
    headers,
    hls: /m3u8/.test(f.protocol ?? ''),
    live,
    durationSec: typeof d.duration === 'number' && !live ? d.duration : null,
    title: d.title ?? null,
  };
}

/**
 * Picks the search result that best matches a Spotify/Deezer track: the
 * closest length within 15 seconds, preferring one that isn't a cover,
 * live or sped-up version unless the original title says so.
 */
export function pickBestMatch(
  results: TrackInfo[],
  want: { title: string; durationSec: number | null },
): TrackInfo | null {
  const candidates = results.filter((r) => r.url && !r.live);
  if (!candidates.length) return null;
  const unwanted =
    /\b(cover|live|karaoke|instrumental|sped ?up|slowed|nightcore|8d|reverb|remix|1 hour|10 hours)\b/i;
  const wantedWords = new Set(
    want.title.toLowerCase().match(/\b(cover|live|karaoke|instrumental|remix|acoustic)\b/g) ?? [],
  );
  const score = (r: TrackInfo): number => {
    let s = 0;
    const bad = r.title.match(unwanted)?.[1]?.toLowerCase();
    if (bad && !wantedWords.has(bad)) s += 1000;
    if (want.durationSec !== null && r.durationSec !== null) {
      const diff = Math.abs(r.durationSec - want.durationSec);
      s += diff <= 15 ? diff : 100 + diff;
    } else s += 50;
    return s;
  };
  return [...candidates].sort((a, b) => score(a) - score(b))[0]!;
}

/** The search to run for a Spotify/Deezer track (or a YouTube one on another site). */
export function matchQuery(t: { title: string; artist: string | null }): string {
  return (t.artist ? `${t.artist} - ${cleanTitle(t.title)}` : cleanTitle(t.title)).slice(0, 200);
}

/** Drops "(Official Video)", "[4K Remaster]" and the like, which only get in the way of a search. */
export function cleanTitle(title: string): string {
  return (
    title
      .replace(
        /\s*[([][^)\]]*\b(official|video|audio|lyrics?|visualizer|hd|hq|4k|remaster(ed)?|explicit|clean)\b[^)\]]*[)\]]/gi,
        '',
      )
      .trim() || title
  );
}

/** YouTube's own "mix" of related songs, used by autoplay. */
export function relatedMixUrl(youtubeUrl: string): string | null {
  const id = youtubeVideoId(youtubeUrl);
  return id ? `https://www.youtube.com/watch?v=${id}&list=RD${id}` : null;
}

export function youtubeVideoId(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.hostname === 'youtu.be') return /^\/([\w-]{11})/.exec(u.pathname)?.[1] ?? null;
    if (YOUTUBE_HOSTS.has(u.hostname))
      return /^[\w-]{11}$/.test(u.searchParams.get('v') ?? '') ? u.searchParams.get('v') : null;
  } catch {
    /* not a URL */
  }
  return null;
}

// ── Spotify & Deezer (no API key: public embed pages and API) ───────────

export interface ListResult {
  title: string | null;
  tracks: TrackInfo[];
}

/** Reads the track list out of an open.spotify.com/embed/... page. */
export function parseSpotifyEmbed(html: string): ListResult {
  const m = /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/.exec(html);
  if (!m) throw new Error("Spotify's page didn't have the expected data");

  const entity = (JSON.parse(m[1]!) as any)?.props?.pageProps?.state?.data?.entity;
  if (!entity || typeof entity !== 'object')
    throw new Error("Spotify's page didn't have the expected data");
  const ms = (v: unknown) => (typeof v === 'number' && v > 0 ? Math.round(v / 1000) : null);
  const clean = (s: unknown) =>
    String(s ?? '')
      .replace(/\u00a0/g, ' ')
      .trim();
  if (entity.type === 'track') {
    const artist = Array.isArray(entity.artists)
      ? entity.artists
          .map((a: { name?: string }) => clean(a?.name))
          .filter(Boolean)
          .join(', ')
      : '';
    return {
      title: null,
      tracks: [spotifyTrack(clean(entity.title ?? entity.name), artist, ms(entity.duration))],
    };
  }
  const list: unknown[] = Array.isArray(entity.trackList) ? entity.trackList : [];
  const tracks = list

    .filter((t: any) => t && t.isPlayable !== false && t.title)

    .map((t: any) => spotifyTrack(clean(t.title), clean(t.subtitle), ms(t.duration)))
    .slice(0, MAX_PLAYLIST_TRACKS);
  return { title: clean(entity.title ?? entity.name) || null, tracks };
}

function spotifyTrack(title: string, artist: string, durationSec: number | null): TrackInfo {
  return { title, url: null, artist: artist || null, durationSec, live: false, source: 'spotify' };
}

/** Reads api.deezer.com/{track|album|playlist}/{id}. */
export function parseDeezer(json: unknown): ListResult {
  const d = json as any;
  if (!d || typeof d !== 'object') throw new Error("Deezer's answer was empty");
  if (d.error) throw new Error(d.error.message ?? 'Deezer refused the request');
  const toTrack = (t: {
    title?: string;
    artist?: { name?: string };
    duration?: number;
  }): TrackInfo => ({
    title: String(t.title ?? '').trim(),
    url: null,
    artist: t.artist?.name ? String(t.artist.name) : null,
    durationSec: typeof t.duration === 'number' ? t.duration : null,
    live: false,
    source: 'deezer',
  });
  if (d.type === 'track') return { title: null, tracks: [toTrack(d)] };
  const data: unknown[] = Array.isArray(d.tracks?.data) ? d.tracks.data : [];
  return {
    title: d.title ? String(d.title) : null,
    tracks: data

      .filter((t: any) => t && t.title && t.readable !== false)

      .map((t: any) => toTrack({ ...t, artist: t.artist ?? d.artist }))
      .slice(0, MAX_PLAYLIST_TRACKS),
  };
}

// ── display ─────────────────────────────────────────────────────────────

export function formatDuration(sec: number | null): string {
  if (sec === null) return '?:??';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  return h
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${m}:${String(s).padStart(2, '0')}`;
}

/** "1:30", "90", "1:02:03" → seconds; null if it isn't a time. */
export function parseTime(text: string): number | null {
  const t = text.trim();
  if (/^\d{1,6}$/.test(t)) return Number(t);
  const m = /^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})$/.exec(t);
  if (!m) return null;
  const [h, min, s] = [Number(m[1] ?? 0), Number(m[2]), Number(m[3])];
  if (s >= 60 || (m[1] !== undefined && min >= 60)) return null;
  return h * 3600 + min * 60 + s;
}

/** ▬▬▬🔘▬▬▬▬ style progress bar for the now-playing card. */
export function progressBar(positionSec: number, durationSec: number | null, width = 14): string {
  if (!durationSec) return '🔴 LIVE';
  const filled = Math.min(
    width - 1,
    Math.max(0, Math.round((positionSec / durationSec) * (width - 1))),
  );
  return `${'▬'.repeat(filled)}🔘${'▬'.repeat(width - 1 - filled)}`;
}

export type LoopMode = 'off' | 'track' | 'queue';
export const NEXT_LOOP: Record<LoopMode, LoopMode> = { off: 'track', track: 'queue', queue: 'off' };

export class UserFacingError extends Error {}

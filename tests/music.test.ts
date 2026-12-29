import { describe, expect, it } from 'vitest';
import {
  MAX_PLAYLIST_TRACKS,
  MAX_TRACK_SECONDS,
  TrackInfo,
  classifyQuery,
  formatDuration,
  matchQuery,
  parseDeezer,
  parseSpotifyEmbed,
  parseStreamInfo,
  parseTime,
  parseYtDlpJson,
  pickBestMatch,
  progressBar,
  relatedMixUrl,
} from '../src/music/resolve';
import { ffmpegArgs } from '../src/music/ffmpeg';

describe('classifyQuery', () => {
  it('accepts YouTube video, short, music and playlist links', () => {
    for (const url of [
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      'https://youtu.be/dQw4w9WgXcQ',
      'https://music.youtube.com/watch?v=abc',
      'https://www.youtube.com/playlist?list=PL123',
    ]) {
      expect(classifyQuery(url)).toEqual({ kind: 'url', url, source: 'youtube' });
    }
  });

  it('accepts SoundCloud links', () => {
    const url = 'https://soundcloud.com/forss/flickermood';
    expect(classifyQuery(url)).toEqual({ kind: 'url', url, source: 'soundcloud' });
  });

  it('reads Spotify songs, albums and playlists, with or without a language part', () => {
    expect(classifyQuery('https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT?si=abc')).toEqual({
      kind: 'spotify',
      type: 'track',
      id: '4cOdK2wGLETKBW3PvgPWqT',
    });
    expect(
      classifyQuery('https://open.spotify.com/intl-de/album/4aawyAB9vmqN3uQ7FjRGTy'),
    ).toMatchObject({
      kind: 'spotify',
      type: 'album',
    });
    expect(classifyQuery('spotify:playlist:37i9dQZF1DXcBWIGoYBM5M')).toMatchObject({
      kind: 'spotify',
      type: 'playlist',
    });
    expect(classifyQuery('https://open.spotify.com/artist/0OdUWJ0sBjDrqHygGUXeCF').kind).toBe(
      'rejected',
    );
  });

  it('reads Deezer links', () => {
    expect(classifyQuery('https://www.deezer.com/en/playlist/908622995')).toEqual({
      kind: 'deezer',
      type: 'playlist',
      id: '908622995',
    });
    expect(classifyQuery('https://www.deezer.com/track/3135556')).toMatchObject({
      kind: 'deezer',
      type: 'track',
    });
  });

  it('refuses short share links with a way forward', () => {
    const r = classifyQuery('https://spotify.link/abc');
    expect(r.kind).toBe('rejected');
    expect(r.kind === 'rejected' && r.reason).toMatch(/full address/);
  });

  it('refuses links to anything else, including local network addresses', () => {
    for (const url of [
      'http://192.168.1.1/admin',
      'http://localhost:8080',
      'https://evil.example/youtube.com',
      'https://youtube.com.evil.example/x',
      'file:///etc/passwd',
    ]) {
      expect(classifyQuery(url).kind, url).not.toBe('url');
    }
    expect(classifyQuery('http://192.168.1.1/admin').kind).toBe('rejected');
  });

  it('treats plain text as a search, even text that starts with a dash', () => {
    expect(classifyQuery('daft punk one more time')).toEqual({
      kind: 'search',
      term: 'daft punk one more time',
      source: 'youtube',
    });
    expect(classifyQuery('--exec rm -rf /')).toMatchObject({
      kind: 'search',
      term: '--exec rm -rf /',
    });
    expect(classifyQuery('lofi', 'soundcloud')).toMatchObject({ source: 'soundcloud' });
  });

  it('rejects empty input', () => {
    expect(classifyQuery('   ').kind).toBe('rejected');
  });
});

describe('parseYtDlpJson', () => {
  it('reads a single video', () => {
    const r = parseYtDlpJson(
      JSON.stringify({
        id: 'a',
        title: 'Song',
        webpage_url: 'https://www.youtube.com/watch?v=a',
        duration: 200,
      }),
    );
    expect(r.tracks).toEqual([
      {
        title: 'Song',
        url: 'https://www.youtube.com/watch?v=a',
        artist: null,
        durationSec: 200,
        live: false,
        source: 'youtube',
      },
    ]);
    expect(r.playlistTitle).toBeNull();
  });

  it('reads a flat playlist and builds URLs from IDs', () => {
    const r = parseYtDlpJson(
      JSON.stringify({
        _type: 'playlist',
        id: 'PL1',
        title: 'Jams',
        entries: [
          { id: 'aaaaaaaaaaa', title: 'One', duration: 100 },
          { id: 'b', title: 'Two', url: 'https://www.youtube.com/watch?v=b', duration: null },
        ],
      }),
    );
    expect(r.playlistTitle).toBe('Jams');
    expect(r.tracks.map((t) => t.url)).toEqual([
      'https://www.youtube.com/watch?v=aaaaaaaaaaa',
      'https://www.youtube.com/watch?v=b',
    ]);
    expect(r.tracks[1]!.durationSec).toBeNull();
  });

  it('keeps live streams (marked live), skips over-long, upcoming and private entries', () => {
    const r = parseYtDlpJson(
      JSON.stringify({
        _type: 'playlist',
        id: 'PL2',
        title: 'Mixed',
        entries: [
          { id: 'okokokokoko', title: 'Fine', duration: 60 },
          {
            id: 'livelivelive',
            title: 'Live',
            is_live: true,
            url: 'https://www.youtube.com/watch?v=l',
          },
          { id: 'longlonglon', title: 'Ten hours', duration: MAX_TRACK_SECONDS + 1 },
          { id: 'soonsoonsoo', title: 'Premiere', live_status: 'is_upcoming' },
          { id: 'ppppppppppp', title: '[Private video]' },
        ],
      }),
    );
    expect(r.tracks.map((t) => [t.title, t.live])).toEqual([
      ['Fine', false],
      ['Live', true],
    ]);
    expect(r.tracks[1]!.durationSec).toBeNull();
    expect(r.skipped).toBe(3);
  });

  it(`caps a playlist at ${MAX_PLAYLIST_TRACKS} tracks`, () => {
    const entries = Array.from({ length: MAX_PLAYLIST_TRACKS + 5 }, (_, i) => ({
      id: `v${String(i).padStart(10, '0')}`,
      title: `T${i}`,
      duration: 10,
    }));
    const r = parseYtDlpJson(
      JSON.stringify({ _type: 'playlist', id: 'PL3', title: 'Big', entries }),
    );
    expect(r.tracks).toHaveLength(MAX_PLAYLIST_TRACKS);
    expect(r.skipped).toBe(5);
  });

  it('does not call a search result a playlist', () => {
    const r = parseYtDlpJson(
      JSON.stringify({
        _type: 'playlist',
        id: 'rick astley',
        title: 'rick astley',
        entries: [{ id: 'dQw4w9WgXcQ', title: 'Song', duration: 10 }],
      }),
    );
    expect(r.playlistTitle).toBeNull();
    expect(r.tracks).toHaveLength(1);
  });

  it('reads SoundCloud search results (API URLs, fractional durations)', () => {
    const r = parseYtDlpJson(
      JSON.stringify({
        _type: 'playlist',
        id: 'lofi',
        extractor_key: 'SoundcloudSearch',
        entries: [
          { url: 'https://api.soundcloud.com/tracks/1', title: 'Chill', duration: 7200.255 },
        ],
      }),
      'soundcloud',
    );
    expect(r.tracks[0]).toMatchObject({
      url: 'https://api.soundcloud.com/tracks/1',
      durationSec: 7200,
      source: 'soundcloud',
    });
  });
});

describe('parseStreamInfo', () => {
  it('reads the media address and safe headers', () => {
    const s = parseStreamInfo(
      JSON.stringify({
        url: 'https://rr1.googlevideo.com/videoplayback?x=1',
        protocol: 'https',
        duration: 213,
        http_headers: { 'User-Agent': 'UA', Bad: 'a\r\nInjected: 1', 'bad header': 'x' },
      }),
    );
    expect(s).toMatchObject({
      url: 'https://rr1.googlevideo.com/videoplayback?x=1',
      hls: false,
      live: false,
      durationSec: 213,
    });
    expect(s.headers).toEqual({ 'User-Agent': 'UA' });
  });

  it('spots HLS (SoundCloud, live streams)', () => {
    expect(
      parseStreamInfo(JSON.stringify({ url: 'https://x/a.m3u8', protocol: 'm3u8_native' })).hls,
    ).toBe(true);
  });

  it('refuses anything that is not https', () => {
    expect(() => parseStreamInfo(JSON.stringify({ url: 'file:///etc/passwd' }))).toThrow();
    expect(() => parseStreamInfo(JSON.stringify({}))).toThrow();
  });
});

describe('ffmpegArgs', () => {
  const base = {
    url: 'https://media/x',
    headers: { 'User-Agent': 'UA' },
    hls: false,
    live: false,
    durationSec: 100,
    title: null,
  };

  it('seeks before the input for direct files, after it for HLS', () => {
    const a = ffmpegArgs(base, 30, 100);
    expect(a.indexOf('-ss')).toBeLessThan(a.indexOf('-i'));
    const h = ffmpegArgs({ ...base, hls: true }, 30, 100);
    expect(h.indexOf('-ss')).toBeGreaterThan(h.indexOf('-i'));
    expect(h).not.toContain('-reconnect');
  });

  it('only allows web protocols and adds volume when it is not 100%', () => {
    const a = ffmpegArgs(base, 0, 50);
    expect(a[a.indexOf('-protocol_whitelist') + 1]).not.toMatch(/file/);
    expect(a[a.indexOf('-af') + 1]).toBe('volume=0.50');
    expect(ffmpegArgs(base, 0, 100)).not.toContain('-af');
    expect(ffmpegArgs(base, 0, 100)).not.toContain('-ss');
    expect(a.at(-1)).toBe('pipe:1');
  });
});

describe('Spotify and Deezer', () => {
  const page = (entity: unknown) =>
    `<html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { state: { data: { entity } } } } })}</script></html>`;

  it('reads a Spotify song', () => {
    const r = parseSpotifyEmbed(
      page({
        type: 'track',
        name: 'One More Time',
        artists: [{ name: 'Daft Punk' }],
        duration: 320357,
      }),
    );
    expect(r.tracks).toEqual([
      {
        title: 'One More Time',
        url: null,
        artist: 'Daft Punk',
        durationSec: 320,
        live: false,
        source: 'spotify',
      },
    ]);
  });

  it('reads a Spotify playlist and drops unplayable entries', () => {
    const r = parseSpotifyEmbed(
      page({
        type: 'playlist',
        name: 'Hits',
        trackList: [
          { title: 'A', subtitle: 'Artist\u00a0One', duration: 1000 },
          { title: 'B', subtitle: 'Two', duration: 2000, isPlayable: false },
        ],
      }),
    );
    expect(r.title).toBe('Hits');
    expect(r.tracks.map((t) => [t.title, t.artist])).toEqual([['A', 'Artist One']]);
  });

  it('throws when Spotify changes its page', () => {
    expect(() => parseSpotifyEmbed('<html></html>')).toThrow();
  });

  it('reads Deezer songs and lists', () => {
    expect(
      parseDeezer({ type: 'track', title: 'Harder', artist: { name: 'Daft Punk' }, duration: 224 })
        .tracks[0],
    ).toMatchObject({
      title: 'Harder',
      artist: 'Daft Punk',
      durationSec: 224,
      source: 'deezer',
    });
    const album = parseDeezer({
      type: 'album',
      title: 'Discovery',
      artist: { name: 'Daft Punk' },
      tracks: {
        data: [
          { title: 'One', duration: 10 },
          { title: 'Gone', readable: false },
        ],
      },
    });
    expect(album.title).toBe('Discovery');
    expect(album.tracks.map((t) => [t.title, t.artist])).toEqual([['One', 'Daft Punk']]);
    expect(() => parseDeezer({ error: { message: 'no data' } })).toThrow('no data');
  });
});

describe('matching Spotify songs on YouTube', () => {
  const r = (title: string, durationSec: number | null, live = false): TrackInfo => ({
    title,
    url: `https://www.youtube.com/watch?v=${title.length}`,
    artist: null,
    durationSec,
    live,
    source: 'youtube',
  });

  it('searches "artist - title"', () => {
    expect(matchQuery({ title: 'Song', artist: 'Band' })).toBe('Band - Song');
    expect(matchQuery({ title: 'Song', artist: null })).toBe('Song');
  });

  it('prefers the closest length and avoids covers and sped-up versions', () => {
    const best = pickBestMatch(
      [
        r('Song (sped up)', 200),
        r('Song cover', 201),
        r('Song (Official Audio)', 214),
        r('Song live', 200, true),
      ],
      { title: 'Song', durationSec: 200 },
    );
    expect(best?.title).toBe('Song (Official Audio)');
  });

  it('keeps a live/remix version when that is what was asked for', () => {
    const best = pickBestMatch([r('Song (Official)', 200), r('Song (Remix)', 260)], {
      title: 'Song - Remix',
      durationSec: 260,
    });
    expect(best?.title).toBe('Song (Remix)');
  });

  it('returns null for no results', () => {
    expect(pickBestMatch([], { title: 'x', durationSec: 1 })).toBeNull();
  });
});

describe('small helpers', () => {
  it('formats durations', () => {
    expect(formatDuration(65)).toBe('1:05');
    expect(formatDuration(3725)).toBe('1:02:05');
    expect(formatDuration(null)).toBe('?:??');
  });

  it('parses seek times', () => {
    expect(parseTime('90')).toBe(90);
    expect(parseTime('1:30')).toBe(90);
    expect(parseTime('1:02:03')).toBe(3723);
    expect(parseTime('1:75')).toBeNull();
    expect(parseTime('abc')).toBeNull();
  });

  it('draws a progress bar', () => {
    expect(progressBar(0, 100, 5)).toBe('🔘▬▬▬▬');
    expect(progressBar(100, 100, 5)).toBe('▬▬▬▬🔘');
    expect(progressBar(10, null)).toContain('LIVE');
  });

  it("builds YouTube's related-songs mix for autoplay", () => {
    expect(relatedMixUrl('https://youtu.be/dQw4w9WgXcQ')).toBe(
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=RDdQw4w9WgXcQ',
    );
    expect(relatedMixUrl('https://soundcloud.com/x')).toBeNull();
  });
});

describe('cleanTitle', () => {
  it('drops video-only extras from titles before searching another site', async () => {
    const { cleanTitle } = await import('../src/music/resolve');
    expect(cleanTitle('Rick Astley - Never Gonna Give You Up (Official Video) (4K Remaster)')).toBe(
      'Rick Astley - Never Gonna Give You Up',
    );
    expect(cleanTitle('Song (Remix)')).toBe('Song (Remix)');
    expect(cleanTitle('Hey Jude (Remastered 2015)')).toBe('Hey Jude');
  });

  it('marks search results so playback can fall back to another site', () => {
    const r = parseYtDlpJson(
      JSON.stringify({
        _type: 'playlist',
        id: 'a song',
        entries: [{ id: 'dQw4w9WgXcQ', title: 'S', duration: 1 }],
      }),
    );
    expect(r.tracks[0]!.searched).toBe(true);
  });
});

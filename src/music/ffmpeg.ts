import { StreamInfo } from './resolve';

/**
 * ffmpeg reads the media address directly, so seeking is instant. HLS
 * (SoundCloud, live streams) is seeked after opening, since its segments
 * can't be jumped into from the start.
 */
export function ffmpegArgs(info: StreamInfo, startSec: number, volume: number): string[] {
  const args = ['-hide_banner', '-loglevel', 'error', '-nostdin'];
  if (!info.hls)
    args.push('-reconnect', '1', '-reconnect_streamed', '1', '-reconnect_delay_max', '5');
  const headers = Object.entries(info.headers)
    .map(([k, v]) => `${k}: ${v}\r\n`)
    .join('');
  if (headers) args.push('-headers', headers);
  // Only web protocols: the address comes from yt-dlp, but never let it name a local file.
  args.push('-protocol_whitelist', 'http,https,tls,tcp,crypto,hls,httpproxy');
  if (startSec > 0 && !info.hls) args.push('-ss', String(startSec));
  args.push('-i', info.url);
  if (startSec > 0 && info.hls) args.push('-ss', String(startSec));
  args.push('-vn', '-ac', '2', '-ar', '48000');
  if (volume !== 100) args.push('-af', `volume=${(volume / 100).toFixed(2)}`);
  args.push('-c:a', 'libopus', '-b:a', '128k', '-f', 'ogg', 'pipe:1');
  return args;
}

/**
 * The fallback: yt-dlp downloads the song and pipes it in (it knows how to
 * get past YouTube's throttling and 403s). Seeking here means skipping the
 * start, which takes a moment longer.
 */
export function ffmpegPipeArgs(startSec: number, volume: number): string[] {
  const args = ['-hide_banner', '-loglevel', 'error', '-i', 'pipe:0'];
  if (startSec > 0) args.push('-ss', String(startSec));
  args.push('-vn', '-ac', '2', '-ar', '48000');
  if (volume !== 100) args.push('-af', `volume=${(volume / 100).toFixed(2)}`);
  args.push('-c:a', 'libopus', '-b:a', '128k', '-f', 'ogg', 'pipe:1');
  return args;
}

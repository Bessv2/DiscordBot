import { spawnSync } from 'node:child_process';
import { config } from '../config';
import { logger } from '../lib/logger';

let toolsFound: boolean | null = null;

/**
 * Startup check: confirms ffmpeg and yt-dlp are installed, so a missing
 * tool shows up once, with the fix, at boot instead of as a confusing
 * failure the first time someone presses play. The result feeds /setup's
 * Music status. Never fatal: the rest of the bot runs either way.
 */
export function checkMusicTools(): void {
  if (!config.ENABLE_MUSIC) {
    toolsFound = false;
    return;
  }
  const missing = ['ffmpeg', 'yt-dlp'].filter((bin) => {
    const r = spawnSync(bin, [bin === 'ffmpeg' ? '-version' : '--version'], {
      stdio: 'ignore',
      timeout: 15_000,
    });
    return r.error !== undefined || r.status !== 0;
  });
  toolsFound = missing.length === 0;
  if (toolsFound) {
    logger.info('Music: ffmpeg and yt-dlp found, /play is ready.');
    return;
  }
  logger.warn(
    `Music: ${missing.join(' and ')} ${missing.length > 1 ? 'are' : 'is'} not installed, so /play won't work.`,
    'The Docker image includes both: run `docker compose pull && docker compose up -d`. ' +
      'Without Docker, install ffmpeg and yt-dlp so both are on the PATH (deploy/install-linux.sh does this), ' +
      'or set ENABLE_MUSIC=false in .env to hide music.',
  );
}

/** Whether music can play on this bot: on, and both tools found at startup. */
export function musicAvailable(): boolean {
  return config.ENABLE_MUSIC && toolsFound !== false;
}

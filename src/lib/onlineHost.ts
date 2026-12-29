// Small, pure helpers for people who run the bot on an online host (Render,
// Railway) from their browser. There's no .env file there, so "fix it in .env"
// would send them looking for something that doesn't exist.

export type OnlineHost = 'Render' | 'Railway' | null;

export interface HostEnv {
  RENDER?: string;
  RAILWAY_PROJECT_ID?: string;
}

/** Both hosts set these variables themselves on everything they run. */
export function detectOnlineHost(env: HostEnv): OnlineHost {
  if (env.RENDER) return 'Render';
  if (env.RAILWAY_PROJECT_ID) return 'Railway';
  return null;
}

/** Where this host changes settings, worded to follow "in", "on" or "check". */
export function settingsPlace(host: OnlineHost): string {
  if (host === 'Render') return "the service's Environment page on Render";
  if (host === 'Railway') return "the service's Variables tab on Railway";
  return '.env';
}

/**
 * On Railway the storage volume is added by hand, and without it every update
 * silently wipes the database. True when the data folder isn't on a volume.
 */
export function railwayStorageMissing(
  host: OnlineHost,
  volumeMountPath: string | undefined,
  dataDir: string,
): boolean {
  if (host !== 'Railway') return false;
  if (!volumeMountPath) return true;
  const mount = volumeMountPath.replace(/\/+$/, '');
  return dataDir !== mount && !dataDir.startsWith(`${mount}/`);
}

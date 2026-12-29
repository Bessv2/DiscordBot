import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { detectOnlineHost, railwayStorageMissing, settingsPlace } from '../src/lib/onlineHost';

const read = (file: string) => readFileSync(join(__dirname, '..', file), 'utf8');

describe('detectOnlineHost', () => {
  it('recognises Render and Railway by the variables they set', () => {
    expect(detectOnlineHost({ RENDER: 'true' })).toBe('Render');
    expect(detectOnlineHost({ RAILWAY_PROJECT_ID: 'abc' })).toBe('Railway');
  });

  it('is null on a normal computer', () => {
    expect(detectOnlineHost({})).toBeNull();
    expect(settingsPlace(null)).toBe('.env');
  });

  it("never points online hosts at a .env file they don't have", () => {
    expect(settingsPlace('Render')).not.toContain('.env');
    expect(settingsPlace('Railway')).not.toContain('.env');
  });
});

describe('railwayStorageMissing', () => {
  it('warns when there is no volume, or it is mounted somewhere else', () => {
    expect(railwayStorageMissing('Railway', undefined, '/app/data')).toBe(true);
    expect(railwayStorageMissing('Railway', '/data', '/app/data')).toBe(true);
    expect(railwayStorageMissing('Railway', '/app/da', '/app/data')).toBe(true);
  });

  it('is quiet when the data folder is on the volume', () => {
    expect(railwayStorageMissing('Railway', '/app/data', '/app/data')).toBe(false);
    expect(railwayStorageMissing('Railway', '/app/data/', '/app/data')).toBe(false);
    expect(railwayStorageMissing('Railway', '/app', '/app/data')).toBe(false);
  });

  it('is quiet everywhere else', () => {
    expect(railwayStorageMissing(null, undefined, '/app/data')).toBe(false);
    expect(railwayStorageMissing('Render', undefined, '/app/data')).toBe(false);
  });
});

describe('files the online hosts read', () => {
  it('has no VOLUME line in the Dockerfile, which Railway refuses to build', () => {
    expect(read('Dockerfile')).not.toMatch(/^\s*VOLUME\b/m);
  });

  it('the container starts with only a token: the migration step has a default database', () => {
    expect(read('docker-entrypoint.sh')).toMatch(
      /export DATABASE_URL="\$\{DATABASE_URL:-file:\.\.\/data\/bot\.db\}"[\s\S]*prisma migrate deploy/,
    );
  });

  it('render.yaml keeps the database on a disk and never contains a token', () => {
    const yaml = read('render.yaml');
    expect(yaml).toMatch(/mountPath: \/app\/data\b/);
    expect(yaml).toMatch(/- key: DISCORD_TOKEN\n\s+sync: false/);
  });
});

import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { backupName } from '../src/lib/backup';

// The launcher (scripts/local.cjs) is plain CommonJS so it runs before
// node_modules exists; its pure parts live in local-helpers.cjs.
const helpers = createRequire(__filename)('../scripts/local-helpers.cjs') as {
  nodeVersionOk: (v: string) => boolean;
  readEnvValue: (text: string, key: string) => string;
  setEnvValue: (text: string, key: string, value: string) => string;
  looksLikeToken: (v: string) => boolean;
  backupFileName: (now?: Date) => string;
  quoteForCmd: (arg: string) => string;
  npmInvocation: (
    npmArgs: string[],
    env: {
      platform: string;
      execPath: string;
      npmExecPath?: string;
      exists: (p: string) => boolean;
    },
  ) => { cmd: string; args: string[]; shell: boolean };
};
const {
  nodeVersionOk,
  readEnvValue,
  setEnvValue,
  looksLikeToken,
  backupFileName,
  quoteForCmd,
  npmInvocation,
} = helpers;

describe('nodeVersionOk', () => {
  it('accepts 22.12 and newer', () => {
    expect(nodeVersionOk('v22.12.0')).toBe(true);
    expect(nodeVersionOk('22.23.5')).toBe(true);
    expect(nodeVersionOk('v24.0.0')).toBe(true);
  });

  it('refuses older versions', () => {
    expect(nodeVersionOk('v22.11.9')).toBe(false);
    expect(nodeVersionOk('v20.18.0')).toBe(false);
    expect(nodeVersionOk('v18.20.4')).toBe(false);
  });
});

describe('readEnvValue', () => {
  const env =
    'DISCORD_TOKEN=\nPREFIX="!"\nLOG_LEVEL=debug # chatty\n  DASHBOARD_PORT = 3000\r\n# ENABLE_MUSIC=true\n';

  it('reads plain, quoted, commented and spaced values', () => {
    expect(readEnvValue(env, 'PREFIX')).toBe('!');
    expect(readEnvValue(env, 'LOG_LEVEL')).toBe('debug');
    expect(readEnvValue(env, 'DASHBOARD_PORT')).toBe('3000');
  });

  it('treats blank, missing and commented-out keys as empty', () => {
    expect(readEnvValue(env, 'DISCORD_TOKEN')).toBe('');
    expect(readEnvValue(env, 'ENABLE_MUSIC')).toBe('');
    expect(readEnvValue(env, 'NOPE')).toBe('');
  });

  it('does not match a key that only ends with the name', () => {
    expect(readEnvValue('MY_DISCORD_TOKEN=x\n', 'DISCORD_TOKEN')).toBe('');
  });
});

describe('setEnvValue', () => {
  it('replaces the existing line and leaves the rest alone', () => {
    const text = '# token\nDISCORD_TOKEN=\n\nPREFIX=!\n';
    expect(setEnvValue(text, 'DISCORD_TOKEN', 'abc')).toBe(
      '# token\nDISCORD_TOKEN=abc\n\nPREFIX=!\n',
    );
  });

  it('keeps Windows line endings', () => {
    expect(setEnvValue('A=1\r\nDISCORD_TOKEN=\r\n', 'DISCORD_TOKEN', 'x')).toBe(
      'A=1\r\nDISCORD_TOKEN=x\r\n',
    );
  });

  it('appends when the key is missing', () => {
    expect(setEnvValue('A=1', 'DISCORD_TOKEN', 'x')).toBe('A=1\nDISCORD_TOKEN=x\n');
    expect(setEnvValue('', 'DISCORD_TOKEN', 'x')).toBe('DISCORD_TOKEN=x\n');
  });

  it('writes $ characters literally', () => {
    expect(setEnvValue('K=\n', 'K', 'a$&b')).toBe('K=a$&b\n');
  });
});

describe('looksLikeToken', () => {
  it('accepts the three-part bot token shape', () => {
    // Built here rather than written out, so GitHub's secret scanning
    // doesn't mistake a made-up token for a leaked one.
    const fake = ['A'.repeat(24), 'B'.repeat(6), 'C'.repeat(38)].join('.');
    expect(looksLikeToken(fake)).toBe(true);
  });

  it('refuses a client secret or a client ID', () => {
    expect(looksLikeToken('aBcDeFgHiJkLmNoPqRsTuVwXyZ012345')).toBe(false);
    expect(looksLikeToken('123456789012345678')).toBe(false);
  });
});

describe('backupFileName', () => {
  it('matches the name the bot prunes (src/lib/backup.ts)', () => {
    const name = backupFileName(new Date('2026-12-03T04:05:06.789Z'));
    expect(name).toBe('bot-20261203-040506.db');
    expect(name).toBe(backupName(new Date('2026-12-03T04:05:06.789Z')));
  });
});

describe('npmInvocation', () => {
  const args = ['ci', '--include=dev', '--no-audit', '--no-fund'];
  const winNode = 'C:\\Program Files\\nodejs\\node.exe';
  const bundledCli = 'C:\\Program Files\\nodejs\\node_modules\\npm\\bin\\npm-cli.js';
  const everywhere = () => true;
  const nowhere = () => false;

  it('runs plain npm without a shell on macOS and Linux', () => {
    for (const platform of ['linux', 'darwin']) {
      expect(
        npmInvocation(args, {
          platform,
          execPath: '/usr/bin/node',
          npmExecPath: '/usr/lib/node_modules/npm/bin/npm-cli.js',
          exists: everywhere,
        }),
      ).toEqual({ cmd: 'npm', args, shell: false });
    }
  });

  it('on Windows, runs npm_execpath with this Node when npm started us', () => {
    const cli = 'C:\\Users\\me\\AppData\\Roaming\\npm\\node_modules\\npm\\bin\\npm-cli.js';
    expect(
      npmInvocation(args, {
        platform: 'win32',
        execPath: winNode,
        npmExecPath: cli,
        exists: everywhere,
      }),
    ).toEqual({ cmd: winNode, args: [cli, ...args], shell: false });
  });

  it('on Windows, finds the npm-cli.js next to node.exe when run directly (start-bot.cmd)', () => {
    const seen: string[] = [];
    const exists = (p: string) => {
      seen.push(p);
      return p === bundledCli;
    };
    expect(npmInvocation(args, { platform: 'win32', execPath: winNode, exists })).toEqual({
      cmd: winNode,
      args: [bundledCli, ...args],
      shell: false,
    });
    expect(seen).toEqual([bundledCli]);
  });

  it("ignores npm_execpath when it is pnpm's or yarn's", () => {
    for (const other of ['C:\\pnpm\\bin\\pnpm.cjs', 'C:\\yarn\\bin\\yarn.js']) {
      const how = npmInvocation(args, {
        platform: 'win32',
        execPath: winNode,
        npmExecPath: other,
        exists: everywhere,
      });
      expect(how.args[0]).toBe(bundledCli);
    }
  });

  it('falls back to npm-cli.js next to node.exe when npm_execpath does not exist', () => {
    const how = npmInvocation(args, {
      platform: 'win32',
      execPath: winNode,
      npmExecPath: 'C:\\old\\npm-cli.js',
      exists: (p) => p === bundledCli,
    });
    expect(how.args[0]).toBe(bundledCli);
  });

  it('otherwise uses the shell with one command string and no args array (no DEP0190)', () => {
    expect(
      npmInvocation(['run', 'build'], { platform: 'win32', execPath: winNode, exists: nowhere }),
    ).toEqual({ cmd: 'npm run build', args: [], shell: true });
  });
});

describe('quoteForCmd', () => {
  it('leaves plain words and flags alone', () => {
    expect(quoteForCmd('--include=dev')).toBe('--include=dev');
    expect(quoteForCmd('C:/bot/x.js')).toBe('C:/bot/x.js');
  });

  it('quotes spaces and shell characters, doubling inner quotes', () => {
    expect(quoteForCmd('a b')).toBe('"a b"');
    expect(quoteForCmd('a&b')).toBe('"a&b"');
    expect(quoteForCmd('%PATH%')).toBe('"%PATH%"');
    expect(quoteForCmd('say "hi"')).toBe('"say ""hi"""');
    expect(quoteForCmd('')).toBe('""');
  });
});

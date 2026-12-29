// Pure helpers for scripts/local.cjs, kept separate so they can be unit
// tested (tests/localLauncher.test.ts) without running the launcher.
'use strict';

const path = require('node:path');

const MIN_NODE = [22, 12, 0];

/** True when a version string like "v22.12.0" is at least MIN_NODE. */
function nodeVersionOk(version, min = MIN_NODE) {
  const parts = String(version).replace(/^v/, '').split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    const have = parts[i] || 0;
    if (have !== min[i]) return have > min[i];
  }
  return true;
}

/** The value of KEY in .env text, without quotes; '' when missing or blank. */
function readEnvValue(text, key) {
  const re = new RegExp(`^[ \\t]*${key}[ \\t]*=([^\r\n]*)`, 'm');
  const match = re.exec(text);
  if (!match) return '';
  let value = match[1].trim();
  if (/^(['"]).*\1$/.test(value)) value = value.slice(1, -1);
  else value = value.replace(/\s+#.*$/, '');
  return value.trim();
}

/** .env text with KEY set to value: replaces the first KEY= line, or appends one. */
function setEnvValue(text, key, value) {
  const re = new RegExp(`^([ \\t]*)${key}[ \\t]*=[^\r\n]*`, 'm');
  const line = `${key}=${value}`;
  if (re.test(text)) return text.replace(re, (_m, indent) => `${indent}${line}`);
  const sep = text === '' || text.endsWith('\n') ? '' : '\n';
  return `${text}${sep}${line}\n`;
}

/** Discord bot tokens are three dot-separated base64url parts; catches pasting the wrong thing. */
function looksLikeToken(value) {
  return /^[\w-]{20,}\.[\w-]{4,}\.[\w-]{20,}$/.test(value.trim());
}

/** Same file name as src/lib/backup.ts backupName(), so the daily pruning counts these too. */
function backupFileName(now = new Date()) {
  return `bot-${now.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15)}.db`;
}

/** One argument for a cmd.exe command line: plain words as they are, anything else in double quotes. */
function quoteForCmd(arg) {
  const s = String(arg);
  return /^[\w@+=:,./-]+$/.test(s) ? s : `"${s.replace(/"/g, '""')}"`;
}

/**
 * How to run `npm <args>`: { cmd, args, shell } for spawnSync.
 *
 * On Windows npm is npm.cmd, which Node only runs through a shell, and Node 24
 * warns (DEP0190) whenever shell is on and args are passed as an array. So on
 * Windows we run npm's own JS entry with this Node instead, no shell at all:
 * npm_execpath when we were started by npm (npm run setup), otherwise the
 * npm-cli.js the Node installer puts next to node.exe (start-bot.cmd runs
 * `node scripts\local.cjs` directly). Only if neither exists (an unusual Node
 * install) do we fall back to the shell, with one pre-quoted command string
 * and no args array, which Node doesn't warn about. macOS/Linux: plain `npm`.
 */
function npmInvocation(npmArgs, { platform, execPath, npmExecPath, exists }) {
  if (platform !== 'win32') return { cmd: 'npm', args: npmArgs, shell: false };
  const win = path.win32;
  const candidates = [];
  // Only npm's own entry: under pnpm or yarn npm_execpath points at them, and
  // `pnpm ci` is not `npm ci`.
  if (npmExecPath && /^npm-cli\.c?js$/i.test(win.basename(npmExecPath)))
    candidates.push(npmExecPath);
  candidates.push(win.join(win.dirname(execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js'));
  for (const cli of candidates) {
    if (exists(cli)) return { cmd: execPath, args: [cli, ...npmArgs], shell: false };
  }
  return { cmd: ['npm', ...npmArgs].map(quoteForCmd).join(' '), args: [], shell: true };
}

module.exports = {
  MIN_NODE,
  quoteForCmd,
  npmInvocation,
  nodeVersionOk,
  readEnvValue,
  setEnvValue,
  looksLikeToken,
  backupFileName,
};

// Runs add-ons: the slow scheduler tick checks each one when it's due, and
// the dashboard's webhook route hands incoming messages to handleHook.
// Every failure is stored on the add-on (shown in the dashboard and
// /addons list) instead of crashing or spamming the log.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { Addon } from '@prisma/client';
import { ChannelType, Client, EmbedBuilder, MessageCreateOptions } from 'discord.js';
import { prisma } from '../lib/db';
import { logger } from '../lib/logger';
import { guildIdsWithModuleOff, isModuleEnabledForGuild } from '../lib/modules';
import {
  AddonKind,
  CHECK_EVERY_MIN,
  FeedItem,
  HookMessage,
  MAX_ADDONS_PER_SERVER,
  isAddonKind,
  parseFeed,
  parseState,
  pickNew,
} from './parse';
import { checkUrl, safeGetText } from './safeFetch';

const COLORS: Record<AddonKind, number> = {
  rss: 0xf26522,
  webhook: 0x5865f2,
};

/**
 * Kinds that existed before (Steam news, Epic free games, game-server
 * watches). Their rows may still be in a server's database: they're never
 * checked again, and lists show them so an admin can remove them.
 */
const RETIRED_NOTE = 'no longer supported (remove it; Steam news works as an RSS feed)';

/** Checks what an admin typed for an add-on's target, and returns it in stored form. */
export function normalizeTarget(
  kind: AddonKind,
  raw: string,
): { ok: true; target: string } | { ok: false; error: string } {
  const v = raw.trim();
  switch (kind) {
    case 'rss': {
      const problem = checkUrl(v);
      return problem ? { ok: false, error: problem } : { ok: true, target: v };
    }
    case 'webhook':
      return { ok: true, target: '' };
  }
}

export const hashSecret = (secret: string) => createHash('sha256').update(secret).digest('hex');

export interface NewAddon {
  guildId: string;
  kind: string;
  name: string;
  channelId: string;
  target: string;
  mentionRoleId: string | null;
  createdBy: string;
}

/** Validates and saves a new add-on. For webhooks, `secret` is returned once and never stored. */
export async function createAddon(
  input: NewAddon,
): Promise<{ ok: true; addon: Addon; secret?: string } | { ok: false; error: string }> {
  if (!isAddonKind(input.kind)) return { ok: false, error: 'Unknown add-on type.' };
  const count = await prisma.addon.count({ where: { guildId: input.guildId } });
  if (count >= MAX_ADDONS_PER_SERVER)
    return {
      ok: false,
      error: `A server can have up to ${MAX_ADDONS_PER_SERVER} add-ons. Remove one first.`,
    };
  const t = normalizeTarget(input.kind, input.target);
  if (!t.ok) return t;
  const name = input.name.trim().slice(0, 80) || defaultName(input.kind, t.target);
  const secret = input.kind === 'webhook' ? randomBytes(24).toString('base64url') : undefined;
  await prisma.guildConfig.upsert({
    where: { id: input.guildId },
    update: {},
    create: { id: input.guildId },
  });
  const addon = await prisma.addon.create({
    data: {
      guildId: input.guildId,
      kind: input.kind,
      name,
      channelId: input.channelId,
      target: t.target,
      mentionRoleId: input.mentionRoleId,
      secretHash: secret ? hashSecret(secret) : null,
      createdBy: input.createdBy,
    },
  });
  return { ok: true, addon, secret };
}

function defaultName(kind: AddonKind, target: string): string {
  switch (kind) {
    case 'rss':
      try {
        return new URL(target).hostname.replace(/^www\./, '');
      } catch {
        return 'Feed';
      }
    case 'webhook':
      return 'Webhook';
  }
}

async function send(client: Client, addon: Addon, options: MessageCreateOptions): Promise<void> {
  const channel = await client.channels.fetch(addon.channelId).catch(() => null);
  if (
    !channel ||
    (channel.type !== ChannelType.GuildText && channel.type !== ChannelType.GuildAnnouncement)
  ) {
    throw new Error("its channel is gone or isn't a text channel; pick another one");
  }
  const role = addon.mentionRoleId;
  await channel.send({
    ...options,
    content: role
      ? `<@&${role}>${options.content ? ` ${options.content}` : ''}`.slice(0, 2000)
      : options.content,
    // Only the role the admin picked can be pinged; text from feeds and
    // webhooks never pings anyone.
    allowedMentions: { parse: [], roles: role ? [role] : [] },
  });
}

function feedEmbed(addon: Addon, item: FeedItem): EmbedBuilder {
  const e = new EmbedBuilder()
    .setColor(COLORS[addon.kind as AddonKind] ?? 0x5865f2)
    .setTitle(item.title.slice(0, 256))
    .setFooter({ text: addon.name.slice(0, 100) });
  if (item.link) e.setURL(item.link);
  if (item.summary) e.setDescription(item.summary);
  if (item.image) e.setImage(item.image);
  if (item.published) e.setTimestamp(item.published);
  return e;
}

/** One check of one add-on. Returns a short summary, or throws with a readable message. */
export async function runAddon(client: Client, addon: Addon): Promise<string> {
  const state = parseState(addon.state);
  const firstRun = addon.lastCheckedAt === null;
  let summary = 'nothing new';
  switch (addon.kind as AddonKind) {
    case 'rss': {
      const items = parseFeed(
        await safeGetText(
          addon.target,
          'application/rss+xml, application/atom+xml, application/xml, text/xml',
        ),
      );
      const { post, seen } = pickNew(items, state.seen, firstRun);
      for (const item of post) await send(client, addon, { embeds: [feedEmbed(addon, item)] });
      await saveState(addon, { ...state, seen });
      summary = firstRun
        ? `connected: ${items.length} existing item(s) skipped, new ones will be posted`
        : `${post.length} new item(s) posted`;
      break;
    }
    case 'webhook':
      summary = 'webhooks post when an app sends to them';
      break;
    default:
      throw new Error(RETIRED_NOTE);
  }
  return summary;
}

async function saveState(addon: Addon, state: Record<string, unknown>): Promise<void> {
  await prisma.addon.update({ where: { id: addon.id }, data: { state: JSON.stringify(state) } });
}

/** Run one add-on now and record the outcome (used by the scheduler and the Test buttons). */
export async function checkAddonNow(
  client: Client,
  addon: Addon,
): Promise<{ ok: boolean; message: string }> {
  try {
    const message = await runAddon(client, addon);
    await prisma.addon.update({
      where: { id: addon.id },
      data: { lastCheckedAt: new Date(), lastError: null },
    });
    return { ok: true, message };
  } catch (err) {
    const message = (err as Error).message.slice(0, 300);
    await prisma.addon
      .update({ where: { id: addon.id }, data: { lastCheckedAt: new Date(), lastError: message } })
      .catch(() => undefined);
    logger.debug(`Add-on ${addon.id} (${addon.kind}) failed: ${message}`);
    return { ok: false, message };
  }
}

let running = false;

/** Slow-tick job: check every enabled add-on that's due, in servers that have add-ons switched on. */
export async function checkAddons(client: Client): Promise<void> {
  if (running) return;
  running = true;
  try {
    const off = await guildIdsWithModuleOff('addons');
    const all = await prisma.addon.findMany({
      where: { enabled: true, kind: { in: ['rss'] } },
      orderBy: { lastCheckedAt: 'asc' },
      take: 200,
    });
    const now = Date.now();
    for (const a of all) {
      if (off.has(a.guildId) || !client.guilds.cache.has(a.guildId)) continue;
      const every = CHECK_EVERY_MIN[a.kind as Exclude<AddonKind, 'webhook'>] ?? 15;
      // A little slack so a 5-minute check isn't pushed to 10 by tick timing.
      if (a.lastCheckedAt && now - a.lastCheckedAt.getTime() < every * 60_000 - 30_000) continue;
      await checkAddonNow(client, a);
    }
  } finally {
    running = false;
  }
}

const hookHits = new Map<number, number[]>();
const HOOK_LIMIT_PER_MIN = 30;

/** Incoming webhook. Returns an HTTP status and a short message for the sender. */
export async function handleHook(
  client: Client,
  id: number,
  secret: string,
  msg: HookMessage | string,
): Promise<{ status: number; message: string }> {
  const addon = Number.isInteger(id) ? await prisma.addon.findUnique({ where: { id } }) : null;
  const ok =
    addon?.kind === 'webhook' &&
    addon.secretHash !== null &&
    timingSafeEqual(Buffer.from(hashSecret(secret)), Buffer.from(addon.secretHash));
  if (!addon || !ok) return { status: 404, message: 'unknown webhook' };
  if (!addon.enabled || !(await isModuleEnabledForGuild(addon.guildId, 'addons')))
    return { status: 403, message: 'this webhook is switched off' };
  if (typeof msg === 'string') return { status: 400, message: msg };
  const now = Date.now();
  const hits = (hookHits.get(id) ?? []).filter((t) => now - t < 60_000);
  if (hits.length >= HOOK_LIMIT_PER_MIN)
    return { status: 429, message: `slow down: at most ${HOOK_LIMIT_PER_MIN} messages a minute` };
  hits.push(now);
  hookHits.set(id, hits);
  try {
    const embeds = msg.embeds?.map((e) => ({
      ...e,
      footer: e.footer ?? { text: msg.username ?? addon.name },
    }));
    await send(client, addon, { content: msg.content, embeds: embeds as never });
    await prisma.addon.update({
      where: { id },
      data: { lastCheckedAt: new Date(), lastError: null },
    });
    return { status: 204, message: '' };
  } catch (err) {
    const message = (err as Error).message.slice(0, 300);
    await prisma.addon
      .update({ where: { id }, data: { lastError: message } })
      .catch(() => undefined);
    return { status: 502, message: `Discord refused the message: ${message}` };
  }
}

/** A plain description of what an add-on watches, for lists. */
export function describeTarget(a: Addon): string {
  switch (a.kind as AddonKind) {
    case 'rss':
      return a.target;
    case 'webhook':
      return 'incoming messages from other apps';
    default:
      return `${a.kind}: ${RETIRED_NOTE}`;
  }
}

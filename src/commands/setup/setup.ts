import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChatInputCommandInteraction,
  EmbedBuilder,
  MessageActionRowComponentBuilder,
  MessageComponentInteraction,
  PermissionFlagsBits,
  SlashCommandBuilder,
  StringSelectMenuBuilder,
} from 'discord.js';
import { Command } from '../types';
import { getOrCreateGuildConfig, prisma } from '../../lib/db';
import { logger } from '../../lib/logger';
import { STATE_ICON, featureStatuses, homeSummary } from '../../setup/status';
import { PRESETS, isPresetId, presetSwitches } from '../../setup/presets';
import { setModuleOn } from '../../lib/modules';
import { hostFacts } from '../../setup/hostFacts';
import {
  PanelCtx,
  PanelId,
  Rendered,
  handlePanel,
  isPanelId,
  renderPanel,
} from '../../setup/panels';

// The in-Discord setup wizard (principle #8): everything past getting the
// bot running happens here, point-and-click. It opens on a feature map —
// every feature, whether it's on, and what it still needs — and each
// feature has its own screen. "Quick start" walks the four essentials in
// order, and "Starting point" switches on a ready-made set of features. Every screen can be skipped, and so can the whole wizard.
//
// State lives in the collector closure; nothing is "in progress" once the
// message stops being used, so there's no cross-restart state to clean up.

const WIZARD_TIMEOUT_MS = 15 * 60_000; // Discord's limit for editing the original reply
const QUICK_START: PanelId[] = ['modlog', 'automod', 'permissions', 'welcome'];

type Row = ActionRowBuilder<MessageActionRowComponentBuilder>;
/** A button/menu click, or a form submitted from the setup message: both can redraw it. */
interface Updatable {
  update(options: Rendered): Promise<unknown>;
}

export const setupCommand: Command = {
  data: new SlashCommandBuilder()
    .setName('setup')
    .setDescription(
      'Set up the bot: a map of every feature, with on/off switches and channel/role pickers.',
    )
    .setDMPermission(false),
  scope: 'admin',
  nativePermission: PermissionFlagsBits.ManageGuild,
  async execute(interaction: ChatInputCommandInteraction) {
    if (!interaction.inCachedGuild()) return;
    const ctx: PanelCtx = {
      guild: interaction.guild,
      invoker: interaction.member,
      gc: await getOrCreateGuildConfig(interaction.guild.id),
      stepLabel: null,
    };
    // Index into QUICK_START while walking it, otherwise null.
    let quickStep: number | null = null;
    let currentPanel: PanelId | null = null;

    const firstTime = !ctx.gc.setupCompleted;
    const response = await interaction.reply({
      ...(await renderMap(ctx, firstTime ? WELCOME : undefined)),
      ephemeral: true,
    });
    const collector = response.createMessageComponentCollector({ time: WIZARD_TIMEOUT_MS });

    const showPanel = async (i: Updatable, panel: PanelId, notice?: string) => {
      currentPanel = panel;
      ctx.stepLabel =
        quickStep === null ? null : `Quick start · step ${quickStep + 1} of ${QUICK_START.length}`;
      await i.update(await renderPanel(panel, ctx, navRow(quickStep), notice));
    };
    const showMap = async (i: MessageComponentInteraction, notice?: string) => {
      currentPanel = null;
      quickStep = null;
      ctx.stepLabel = null;
      ctx.gc = await prisma.guildConfig.findUniqueOrThrow({ where: { id: ctx.guild.id } });
      await i.update(await renderMap(ctx, notice));
    };

    collector.on('collect', async (i) => {
      if (i.user.id !== interaction.user.id) {
        await i.reply({
          content:
            'Only the person who ran `/setup` can use these buttons. Run `/setup` yourself to get your own.',
          ephemeral: true,
        });
        return;
      }
      const [, scope, action = '', arg = ''] = i.customId.split(':');

      try {
        if (scope === 'nav') {
          if (action === 'open' && i.isStringSelectMenu() && isPanelId(i.values[0]!))
            return await showPanel(i, i.values[0] as PanelId);
          if (action === 'map') return await showMap(i);
          if (action === 'presets') {
            currentPanel = null;
            quickStep = null;
            return await i.update(renderPresets());
          }
          if (action === 'preset' && isPresetId(arg)) {
            for (const [id, on] of presetSwitches(arg)) await setModuleOn(ctx.guild.id, id, on);
            const p = PRESETS.find((x) => x.id === arg)!;
            logger.info(
              `/setup: ${interaction.user.tag} applied the "${p.label}" preset in guild ${ctx.guild.id}`,
            );
            return await showMap(
              i,
              `${p.emoji} **${p.label}** applied. Features that need a channel show ◽ until you pick one: open them from the menus below.`,
            );
          }
          if (action === 'quick') {
            quickStep = 0;
            return await showPanel(i, QUICK_START[0]!);
          }
          if (action === 'next') {
            // In quick start, Skip/Next moves on; anywhere else it returns to the map.
            if (quickStep !== null && quickStep + 1 < QUICK_START.length) {
              quickStep++;
              return await showPanel(i, QUICK_START[quickStep]!);
            }
            const finishedQuick = quickStep !== null;
            return await showMap(
              i,
              finishedQuick
                ? 'Essentials done! Turn on anything else you want below, or press **Done**.'
                : undefined,
            );
          }
          if (action === 'done') {
            ctx.gc = await prisma.guildConfig.update({
              where: { id: ctx.guild.id },
              data: { setupCompleted: true },
            });
            collector.stop('done');
            return await i.update(await renderDone(ctx));
          }
          return;
        }

        // A click on a screen that's no longer showing (double-click, lag): acknowledge quietly.
        if (!isPanelId(scope!) || scope !== currentPanel) return await i.deferUpdate();
        const result = await handlePanel(scope, i, action, ctx);
        if (result.modal === null) return; // form closed: opening it already answered the click
        ctx.gc = await prisma.guildConfig.findUniqueOrThrow({ where: { id: ctx.guild.id } });
        if (result.modal === undefined) await showPanel(i, scope, result.notice);
        else if (result.modal.isFromMessage()) await showPanel(result.modal, scope, result.notice);
        else await result.modal.reply({ content: result.notice ?? 'Saved.', ephemeral: true });
      } catch (err) {
        logger.error(
          `/setup: ${scope}:${action} failed in guild ${ctx.guild.id}: ${(err as Error).stack ?? err}`,
        );
        await i
          .reply({
            content: 'Something went wrong saving that. Please try again.',
            ephemeral: true,
          })
          .catch(() => undefined);
      }
    });

    collector.on('end', async (_c, reason) => {
      if (reason !== 'time') return;
      await interaction
        .editReply({
          embeds: [
            new EmbedBuilder()
              .setTitle('Setup closed')
              .setDescription(
                'Everything you changed is saved. Run `/setup` any time to carry on.',
              ),
          ],
          components: [],
        })
        .catch(() => undefined);
    });
  },
};

const WELCOME =
  '👋 **Welcome!** Two ways to start: **Quick start** walks you through the essentials one screen at a time, or **Starting point** switches on a ready-made set of features in one click. ' +
  'You can skip anything and come back with `/setup` any time.';

async function renderMap(ctx: PanelCtx, notice?: string): Promise<Rendered> {
  const statuses = featureStatuses(ctx.gc, await hostFacts(ctx.guild.id));
  const home = homeSummary(statuses);
  const embed = new EmbedBuilder()
    .setTitle('🧭 Server setup')
    .setColor(0x5865f2)
    .setDescription(
      `${notice ? `${notice}\n\n` : ''}**Start here**\n${home.essentials}`.slice(0, 4096),
    );
  if (home.attention) embed.addFields({ name: '⚠️ Needs attention', value: home.attention });
  embed.addFields(home.groups).setFooter({
    text: `${home.onCount} of ${statuses.length} features on · ✅ working · ◽ pick a channel · ⬜ off · ⚠️ needs something · Changes save instantly.`,
  });

  // One menu per group: a Discord menu holds at most 25 options.
  const STATE_WORD = {
    on: 'Working',
    idle: 'On, pick a channel to start it',
    off: 'Off',
    needs: 'Needs attention',
  } as const;
  const menus = (['Moderation', 'Community', 'Music & media'] as const).map((group, n) =>
    new StringSelectMenuBuilder()
      .setCustomId(`setup:nav:open:${n}`)
      .setPlaceholder(`${['🛡️', '🏘️', '🎵'][n]} ${group}: open a feature…`)
      .addOptions(
        statuses
          .filter((s) => s.group === group)
          .slice(0, 25)
          .map((s) => ({
            label: s.name.slice(0, 100),
            value: s.id,
            emoji: s.emoji,
            description: STATE_WORD[s.state],
          })),
      ),
  );
  const buttons = new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId('setup:nav:quick')
      .setLabel('Quick start')
      .setStyle(ButtonStyle.Primary)
      .setEmoji('🚀'),
    new ButtonBuilder()
      .setCustomId('setup:nav:presets')
      .setLabel('Starting point')
      .setStyle(ButtonStyle.Secondary)
      .setEmoji('🎛️'),
    new ButtonBuilder()
      .setCustomId('setup:nav:done')
      .setLabel(ctx.gc.setupCompleted ? 'Done' : 'Skip for now / Done')
      .setStyle(ButtonStyle.Success),
  );
  return {
    embeds: [embed],
    components: [
      buttons,
      ...menus.map((m) =>
        new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(m),
      ),
    ],
  };
}

function renderPresets(): Rendered {
  const embed = new EmbedBuilder()
    .setTitle('🎛️ Pick a starting point')
    .setColor(0x5865f2)
    .setDescription(
      'This switches a ready-made set of features on or off in one go. Nothing is deleted: channels, roles and settings you already picked stay, so you can switch any feature back on later.\n\n' +
        PRESETS.map((p) => `${p.emoji} **${p.label}**: ${p.description}`).join('\n\n'),
    )
    .setFooter({ text: 'AI triage, plugins and ban sharing are never changed by these.' });
  return {
    embeds: [embed],
    components: [
      new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(
        ...PRESETS.map((p) =>
          new ButtonBuilder()
            .setCustomId(`setup:nav:preset:${p.id}`)
            .setLabel(p.label)
            .setEmoji(p.emoji)
            .setStyle(p.id === 'community' ? ButtonStyle.Primary : ButtonStyle.Secondary),
        ),
      ),
      new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId('setup:nav:map')
          .setLabel('◀ Back')
          .setStyle(ButtonStyle.Secondary),
      ),
    ],
  };
}

function navRow(quickStep: number | null): Row {
  const inQuick = quickStep !== null;
  const last = inQuick && quickStep === QUICK_START.length - 1;
  return new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId('setup:nav:next')
      .setLabel(inQuick ? (last ? 'Finish quick start ▶' : 'Next / Skip ▶') : 'Skip — back to map')
      .setStyle(inQuick ? ButtonStyle.Primary : ButtonStyle.Secondary),
    ...(inQuick
      ? [
          new ButtonBuilder()
            .setCustomId('setup:nav:map')
            .setLabel('◀ Feature map')
            .setStyle(ButtonStyle.Secondary),
        ]
      : []),
    new ButtonBuilder()
      .setCustomId('setup:nav:done')
      .setLabel('Done')
      .setStyle(ButtonStyle.Success),
  );
}

async function renderDone(ctx: PanelCtx): Promise<Rendered> {
  const statuses = featureStatuses(ctx.gc, await hostFacts(ctx.guild.id));
  const on = statuses.filter((s) => s.state === 'on' || s.state === 'needs').length;
  const needs = statuses.filter((s) => s.state === 'needs');
  const embed = new EmbedBuilder()
    .setTitle('Setup saved ✅')
    .setColor(0x57f287)
    .setDescription(
      `${on} of ${statuses.length} features are working.` +
        (needs.length
          ? `\n\n**Still needs attention:**\n${needs.map((s) => `${STATE_ICON.needs} ${s.emoji} ${s.name} — ${s.detail}`).join('\n')}`
          : '') +
        '\n\nRun `/setup` any time to change things, or `/config view` for a quick summary.',
    );
  return { embeds: [embed], components: [] };
}

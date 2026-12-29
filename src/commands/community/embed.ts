import {
  ActionRowBuilder,
  ChannelType,
  ChatInputCommandInteraction,
  EmbedBuilder,
  ModalBuilder,
  PermissionFlagsBits,
  SlashCommandBuilder,
  TextInputBuilder,
  TextInputStyle,
} from 'discord.js';
import { Command } from '../types';
import { parseMessageLink, readEmbedForm } from '../../lib/embedForm';

export const embedCommand: Command = {
  data: new SlashCommandBuilder()
    .setName('embed')
    .setDescription(
      'Write a styled message (title, text, colour, image) that the bot posts, or edit one it posted.',
    )
    .addChannelOption((o) =>
      o
        .setName('channel')
        .setDescription('Where to post it (default: here)')
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
    )
    .addStringOption((o) =>
      o
        .setName('edit')
        .setDescription('Instead, edit this message the bot posted (paste its link)')
        .setMaxLength(200),
    )
    .setDMPermission(false),
  scope: 'admin',
  nativePermission: PermissionFlagsBits.ManageMessages,
  async execute(interaction: ChatInputCommandInteraction) {
    if (!interaction.inCachedGuild()) return;
    const editLink = interaction.options.getString('edit');
    let target = null;
    if (editLink) {
      const ids = parseMessageLink(editLink, interaction.guild.id);
      const ch = ids ? interaction.guild.channels.cache.get(ids.channelId) : null;
      target =
        ids && ch?.isTextBased() ? await ch.messages.fetch(ids.messageId).catch(() => null) : null;
      if (!target || target.author.id !== interaction.client.user.id) {
        await interaction.reply({
          content:
            'I can only edit messages I posted. Right-click the message → **Copy Message Link** and paste that.',
          ephemeral: true,
        });
        return;
      }
    }
    const old = target?.embeds[0];
    const channel = interaction.options.getChannel('channel') ?? interaction.channel;
    if (!target && (!channel || !('send' in channel) || !channel.isSendable())) {
      await interaction.reply({ content: "I can't post in that channel.", ephemeral: true });
      return;
    }

    const field = (
      id: string,
      label: string,
      value: string | null | undefined,
      style = TextInputStyle.Short,
      max = 256,
    ) =>
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId(id)
          .setLabel(label)
          .setStyle(style)
          .setRequired(false)
          .setMaxLength(max)
          .setValue((value ?? '').slice(0, max)),
      );
    const modalId = `embed_form:${interaction.id}`;
    await interaction.showModal(
      new ModalBuilder()
        .setCustomId(modalId)
        .setTitle(target ? 'Edit message' : 'New message')
        .addComponents(
          field('title', 'Title', old?.title),
          field(
            'description',
            'Text (markdown works)',
            old?.description,
            TextInputStyle.Paragraph,
            4000,
          ),
          field(
            'color',
            'Colour (e.g. blue, red, #5865F2)',
            old?.hexColor,
            TextInputStyle.Short,
            20,
          ),
          field('image', 'Image link (https://…)', old?.image?.url, TextInputStyle.Short, 500),
          field('footer', 'Small text at the bottom', old?.footer?.text, TextInputStyle.Short, 200),
        ),
    );
    const sub = await interaction
      .awaitModalSubmit({
        time: 15 * 60_000,
        filter: (m) => m.customId === modalId && m.user.id === interaction.user.id,
      })
      .catch(() => null);
    if (!sub) return;
    const get = (id: string) => sub.fields.getTextInputValue(id);
    const { parts, error } = readEmbedForm({
      title: get('title'),
      description: get('description'),
      color: get('color'),
      image: get('image'),
      footer: get('footer'),
    });
    if (error) {
      await sub.reply({
        content: `${error} Nothing was posted; run \`/embed\` again.`,
        ephemeral: true,
      });
      return;
    }
    const embed = new EmbedBuilder()
      .setTitle(parts.title)
      .setDescription(parts.description)
      .setColor(parts.color ?? 0x5865f2)
      .setImage(parts.imageUrl)
      .setFooter(parts.footer ? { text: parts.footer } : null);
    const ok = target
      ? await target.edit({ embeds: [embed], allowedMentions: { parse: [] } }).then(
          () => true,
          () => false,
        )
      : await (channel as import('discord.js').SendableChannels)
          .send({ embeds: [embed], allowedMentions: { parse: [] } })
          .then(
            () => true,
            () => false,
          );
    await sub.reply({
      content: ok
        ? target
          ? '✏️ Message updated.'
          : `📨 Posted in ${channel}.`
        : "I couldn't post that. Check my permissions in that channel.",
      ephemeral: true,
    });
  },
};

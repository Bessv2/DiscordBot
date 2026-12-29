import { ChatInputCommandInteraction, SlashCommandBuilder } from 'discord.js';
import { Command } from '../types';
import { DJ_ONLY, canControl, listening } from '../../music/control';
import { LoopMode, UserFacingError, formatDuration, parseTime } from '../../music/resolve';

// Everything else for music. The everyday actions have their own short
// commands (/play, /skip, /stop, /queue, /nowplaying); these are the extras.
export const musicCommand: Command = {
  data: new SlashCommandBuilder()
    .setName('music')
    .setDescription('More music controls: pause, loop, volume, seek, shuffle, autoplay, 24/7.')
    .addSubcommand((sc) => sc.setName('pause').setDescription('Pause the music'))
    .addSubcommand((sc) => sc.setName('resume').setDescription('Carry on playing'))
    .addSubcommand((sc) =>
      sc
        .setName('loop')
        .setDescription('Repeat the current song or the whole queue')
        .addStringOption((o) =>
          o
            .setName('mode')
            .setDescription('What to repeat')
            .setRequired(true)
            .addChoices(
              { name: 'Off', value: 'off' },
              { name: 'This song', value: 'track' },
              { name: 'The whole queue', value: 'queue' },
            ),
        ),
    )
    .addSubcommand((sc) =>
      sc
        .setName('volume')
        .setDescription('Set the volume for everyone (100 is normal)')
        .addIntegerOption((o) =>
          o
            .setName('percent')
            .setDescription('1-200')
            .setRequired(true)
            .setMinValue(1)
            .setMaxValue(200),
        ),
    )
    .addSubcommand((sc) =>
      sc
        .setName('seek')
        .setDescription('Jump to a time in the current song')
        .addStringOption((o) =>
          o
            .setName('time')
            .setDescription('e.g. 1:30, or 90 for 90 seconds')
            .setRequired(true)
            .setMaxLength(10),
        ),
    )
    .addSubcommand((sc) => sc.setName('shuffle').setDescription('Shuffle the queue'))
    .addSubcommand((sc) =>
      sc
        .setName('remove')
        .setDescription('Remove a song from the queue')
        .addIntegerOption((o) =>
          o
            .setName('position')
            .setDescription('Its number in /queue')
            .setRequired(true)
            .setMinValue(1),
        ),
    )
    .addSubcommand((sc) =>
      sc
        .setName('move')
        .setDescription('Move a song to another place in the queue')
        .addIntegerOption((o) =>
          o.setName('from').setDescription('Its number in /queue').setRequired(true).setMinValue(1),
        )
        .addIntegerOption((o) =>
          o
            .setName('to')
            .setDescription('The new number (1 = next)')
            .setRequired(true)
            .setMinValue(1),
        ),
    )
    .addSubcommand((sc) =>
      sc.setName('clear').setDescription('Empty the queue (the current song keeps playing)'),
    )
    .addSubcommand((sc) =>
      sc
        .setName('autoplay')
        .setDescription('When the queue runs out, keep playing related songs')
        .addBooleanOption((o) => o.setName('on').setDescription('On or off').setRequired(true)),
    )
    .addSubcommand((sc) =>
      sc
        .setName('stay')
        .setDescription(
          '24/7: stay in voice when the queue ends or everyone leaves (until /stop or a restart)',
        )
        .addBooleanOption((o) => o.setName('on').setDescription('On or off').setRequired(true)),
    )
    .setDMPermission(false),
  scope: 'utility',
  nativePermission: null,
  async execute(interaction: ChatInputCommandInteraction) {
    if (!interaction.inCachedGuild()) return;
    const sub = interaction.options.getSubcommand();
    const idleOk = sub === 'stay' || sub === 'autoplay' || sub === 'clear';
    const music = await listening(interaction, { needPlaying: !idleOk });
    if (!music) return;
    const member = interaction.member;
    const say = (content: string) => interaction.reply({ content, allowedMentions: { parse: [] } });
    const deny = (content: string) =>
      interaction.reply({ content, ephemeral: true, allowedMentions: { parse: [] } });

    // Pausing is for anyone listening; the rest needs the DJ role if one is set.
    if (sub === 'pause' || sub === 'resume') {
      const ok = sub === 'pause' ? music.pause() : music.resume();
      await (ok
        ? say(sub === 'pause' ? '⏸️ Paused.' : '▶️ Resumed.')
        : deny(`Already ${sub === 'pause' ? 'paused' : 'playing'}.`));
      return;
    }

    if (sub === 'remove') {
      const pos = interaction.options.getInteger('position', true);
      const track = music.queue[pos - 1];
      if (!track) return void (await deny(`There's no song #${pos} in the queue.`));
      if (!(await canControl(member, music, track.requestedById)))
        return void (await deny(DJ_ONLY));
      music.queue.splice(pos - 1, 1);
      await say(`🗑️ Removed **${track.title}**.`);
      return;
    }

    if (!(await canControl(member, music, null))) return void (await deny(DJ_ONLY));

    switch (sub) {
      case 'loop': {
        const mode = interaction.options.getString('mode', true) as LoopMode;
        music.setLoop(mode);
        await say(
          {
            off: '➡️ Loop is off.',
            track: '🔂 Repeating this song.',
            queue: '🔁 Repeating the whole queue.',
          }[mode],
        );
        return;
      }
      case 'volume': {
        const pct = interaction.options.getInteger('percent', true);
        await interaction.deferReply();
        await music.setVolume(pct);
        await interaction.editReply(`🔊 Volume set to **${music.volume}%**.`);
        return;
      }
      case 'seek': {
        const sec = parseTime(interaction.options.getString('time', true));
        if (sec === null) return void (await deny('Give a time like `1:30` or `90`.'));
        await interaction.deferReply();
        try {
          await music.seek(sec);
          await interaction.editReply(`⏩ Jumped to \`${formatDuration(sec)}\`.`);
        } catch (err) {
          if (!(err instanceof UserFacingError)) throw err;
          await interaction.editReply(err.message);
        }
        return;
      }
      case 'shuffle':
        if (music.queue.length < 2)
          return void (await deny('Not enough songs in the queue to shuffle.'));
        music.shuffle();
        await music.refreshNowPlaying();
        await say(`🔀 Shuffled ${music.queue.length} songs.`);
        return;
      case 'move': {
        const from = interaction.options.getInteger('from', true);
        const to = Math.min(interaction.options.getInteger('to', true), music.queue.length);
        const track = music.queue[from - 1];
        if (!track) return void (await deny(`There's no song #${from} in the queue.`));
        music.queue.splice(from - 1, 1);
        music.queue.splice(to - 1, 0, track);
        await music.refreshNowPlaying();
        await say(`↕️ Moved **${track.title}** to #${to}.`);
        return;
      }
      case 'clear': {
        const n = music.queue.length;
        music.queue.length = 0;
        await music.refreshNowPlaying();
        await say(`🧹 Cleared ${n} songs from the queue.`);
        return;
      }
      case 'autoplay': {
        music.autoplay = interaction.options.getBoolean('on', true);
        await music.refreshNowPlaying();
        await say(
          music.autoplay
            ? "♾️ Autoplay on: when the queue runs out, I'll keep going with related songs (YouTube songs only)."
            : 'Autoplay off.',
        );
        return;
      }
      case 'stay': {
        music.setStay(interaction.options.getBoolean('on', true));
        await say(
          music.stay
            ? "📌 24/7 on: I'll stay in the voice channel until `/stop` (or the bot restarts)."
            : "24/7 off: I'll leave when the queue ends or everyone leaves.",
        );
        return;
      }
    }
  },
};

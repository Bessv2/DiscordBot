import { Command } from './types';
import { warnCommand } from './moderation/warn';
import { kickCommand } from './moderation/kick';
import { banCommand } from './moderation/ban';
import { timeoutCommand } from './moderation/timeout';
import { muteCommand } from './moderation/mute';
import { unmuteCommand } from './moderation/unmute';
import { casesCommand } from './moderation/cases';
import { userinfoCommand } from './utility/userinfo';
import { serverinfoCommand } from './utility/serverinfo';
import { setupCommand } from './setup/setup';
import { configCommand } from './setup/config';
import { lockdownCommand } from './setup/lockdown';
import { xpCommand } from './setup/xp';
import { tagCommand } from './fun/tag';
import { reactionroleCommand } from './fun/reactionrole';
import { starboardCommand } from './fun/starboard';
import { rankCommand } from './fun/rank';
import { leaderboardCommand } from './fun/leaderboard';
import { welcomeCommand } from './setup/welcome';
import { birthdayCommand } from './fun/birthday';
import { streamwatchCommand } from './fun/streamwatch';
import { musicCommand } from './music/music';
import { rolemenuCommand } from './community/rolemenu';
import { embedCommand } from './community/embed';
import { playCommand } from './music/play';
import { skipCommand } from './music/skip';
import { stopCommand } from './music/stop';
import { queueCommand } from './music/queue';
import { nowPlayingCommand } from './music/nowplaying';
import { purgeCommand } from './moderation/purge';
import { slowmodeCommand } from './moderation/slowmode';
import { lockCommand, unlockCommand } from './moderation/lock';
import { unbanCommand } from './moderation/unban';
import { roleCommand } from './moderation/role';
import { helpCommand } from './utility/help';
import { dashboardCommand } from './setup/dashboard';
import { addonsCommand } from './community/addons';
import { exportcasesCommand } from './moderation/exportcases';
import { bannetworkCommand } from './moderation/bannetwork';
import { ticketCommand } from './community/ticket';
import { giveawayCommand } from './community/giveaway';
import { suggestCommand, suggestionCommand } from './community/suggest';
import { autoresponderCommand } from './community/autoresponder';
import { announceCommand } from './community/announce';
import { voiceCommand } from './community/voice';

// One command = one file/module (section 8) — this is the only place they
// get wired together, for live command dispatch and for registering the
// commands with Discord (commandSync.ts on startup, or `deploy-commands`).
export const commands: Command[] = [
  warnCommand,
  kickCommand,
  banCommand,
  timeoutCommand,
  muteCommand,
  unmuteCommand,
  casesCommand,
  userinfoCommand,
  serverinfoCommand,
  setupCommand,
  configCommand,
  lockdownCommand,
  xpCommand,
  tagCommand,
  reactionroleCommand,
  starboardCommand,
  rankCommand,
  leaderboardCommand,
  welcomeCommand,
  birthdayCommand,
  streamwatchCommand,
  playCommand,
  skipCommand,
  stopCommand,
  queueCommand,
  nowPlayingCommand,
  musicCommand,
  rolemenuCommand,
  embedCommand,
  purgeCommand,
  slowmodeCommand,
  lockCommand,
  unlockCommand,
  unbanCommand,
  roleCommand,
  helpCommand,
  dashboardCommand,
  addonsCommand,
  exportcasesCommand,
  bannetworkCommand,
  ticketCommand,
  giveawayCommand,
  suggestCommand,
  suggestionCommand,
  autoresponderCommand,
  announceCommand,
  voiceCommand,
];

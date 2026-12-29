# Running the bot online (nothing on your computer)

The bot runs on a hosting company's servers, and you set it up from your web browser, even on a phone. Nothing to install, no commands, no Docker, and your own computer can be off. It's still *your* bot: your account, your database, your token.

| | **Render** (easiest) | **Railway** |
| --- | --- | --- |
| Setup | One button, one box to fill in | About ten clicks |
| Storage for the bot's data | Set up for you | You add it (step 3 below) |
| Price | About **$7.25 a month** ($7 + $0.25 for 1 GB of storage) | From **$5 a month**, which includes $5 of usage |
| Updates | One click when you want them | One click, or on a schedule |

Prices were checked in December 2026 on [Render's](https://render.com/pricing) and [Railway's](https://docs.railway.com/pricing/plans) own pages; look there before you decide.

**Is there a free way?** Not one that stays online. Free plans put a program to sleep when nobody visits it, or don't include storage, so the bot would go offline or forget its settings. To pay nothing, run it on a computer you leave on: see [Three ways to run it](../README.md#three-ways-to-run-it).

> **Already running the bot on your PC with the same token? Stop that one first.** Two copies with one token both answer every command. The online bot also starts with an empty database, so you'll run `/setup` again.

## First: get your bot token

1. Go to <https://discord.com/developers/applications> and log in with Discord.
2. Click **New Application**, name it, and click **Create**.
3. Open **Bot** in the left menu, click **Reset Token**, confirm, then click **Copy**.

Treat the token like a password. The only place to paste it is the box on Render or Railway described below.

## Render

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/Bessv2/DiscordBot)

1. Click the button and sign in to Render, or make an account. Render asks for a payment card, because its free plan can't run a bot.
2. Paste your token in the **DISCORD_TOKEN** box and approve the deployment. Storage and everything else are already filled in.
3. When it says the bot is live, open **discord-mod-bot** → **Logs**. Look for `The bot isn't in any server yet. Open this link in your browser...`, and open the link under it.
4. Pick your server and click **Authorize**. Then [finish in Discord](#last-finish-in-discord).

**Updating:** open the service → **Manual Deploy** → **Deploy latest reference**. Render doesn't update it by itself.

**Changing a setting later:** the service's **Environment** page.

## Railway

1. Sign in at [railway.com](https://railway.com), click **New Project**, and choose **Empty project**.
2. Click **Add a Service** → **Docker Image**, type `ghcr.io/bessv2/discordbot:latest`, and press Enter. Don't deploy yet.
3. **Add storage. Don't skip this:** right-click the new service → **Attach Volume**, and set the mount path to `/app/data`. Without it, every update wipes the bot's settings and case history. (The bot's log warns you if it's missing.)
4. Open the service's **Variables** tab and add `DISCORD_TOKEN` with your token as the value.
5. Click **Deploy**.
6. When it's running, open the deployment's logs. Look for `The bot isn't in any server yet. Open this link in your browser...`, open the link under it, pick your server and click **Authorize**. Then [finish in Discord](#last-finish-in-discord).

**Updating:** Railway shows an update button in the service's settings when there's a new version. You can also give it a schedule there, so it updates by itself.

**Changing a setting later:** the service's **Variables** tab.

## Last: finish in Discord

1. In **Server Settings → Roles**, drag the bot's role above the roles it should be able to moderate.
2. Type `/setup` in your server. Everything else is set there. (New commands can take a few minutes to appear.)

## Optional features

Wherever the README says to change a line in `.env`, add it on the **Environment** page (Render) or **Variables** tab (Railway) instead, for example `ENABLE_GUILD_MEMBERS` with the value `true` for welcome messages. The [table in the README](../README.md#step-3--create-your-bot-on-discord-and-copy-its-token) lists which ones also need a switch turned on at Discord. Skip `DATABASE_URL`, `BOT_IMAGE_TAG`, `COMPOSE_PROFILES` and `TZ`: they don't apply here.

**Music** works, but YouTube often blocks hosting companies' servers. The bot then plays the song from SoundCloud where it can. If music matters most to you, a computer at home does it better.

**The web dashboard** works on Railway, which can give the bot a public https address:

1. **Variables:** add `ENABLE_DASHBOARD` = `true` and `DASHBOARD_PORT` = `3000`.
2. **Settings → Networking → Generate Domain**, with port `3000`.
3. Add `DASHBOARD_URL` = `https://` followed by the domain Railway gave you.

Only server admins can sign in, each with a one-time link from `/dashboard`. The Render button sets the bot up with no public address, so the dashboard isn't available there; `/setup` has the same settings.

## If something goes wrong

Open the logs. Problems come with a line starting `-> Fix:` that says what to change and where.

| What you see | What to do |
| --- | --- |
| `DISCORD_TOKEN is required` | The token box was empty. Add it on the Environment page or Variables tab, save, and deploy again. |
| `Discord rejected the bot token` | Click **Reset Token** at Discord again, and paste the new one. |
| `No storage volume on "/app/data"` | Railway step 3 was skipped. Add the volume, then deploy. |
| Every command answers twice | Another copy is running with the same token, for example on your PC. Stop one. |

## For developers: a fork, or a Railway button

- **Your own changed version:** both hosts can build the `Dockerfile` from your fork (`railway.json` already tells Railway to). The storage must still be mounted at `/app/data`.
- **A one-click Railway button** needs a published Railway template, which has to be made in someone's Railway account: set the bot up as above, then **Settings → Generate Template from Project**, and add the link Railway gives you to the README.

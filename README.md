# Stable SMP Website — Phase 6D

Standalone public website and StableCore management portal. This repository contains only
the website, serverless website API routes, artwork, local build tools, and tests.
The Discord bot and Minecraft plugin must be hosted independently.

## Deploy to Vercel

Import this repo at https://vercel.com/new. Use the Other framework preset, root directory
`.`, no install or build command, and output directory `.`. The committed index.html
is already generated; vercel.json specifies the static deployment settings.
The api/ directory contains serverless functions.

Configure the server-side variables listed in .env.example in Vercel Project Settings.
For Discord OAuth, set the exact deployed HTTPS origin as WEB_ORIGIN and register:
`https://YOUR-SITE/api/portal?action=callback` in the Discord Developer Portal.

STABLECORE_API_URL is the separately hosted bot HTTPS origin; WEB_BRIDGE_SECRET must
match the bot configuration; WEB_SESSION_SECRET is a separate random secret.
Do not commit real credentials or tokens. Public pages can be deployed before the bot
is running; live dashboard features and ticket relay need the authenticated bot API.
The site is not a host for the persistent Discord Gateway or Minecraft plugin.

## Local development

Run `npm run build` after editing index.src.html or components (requires Python 3).
Run `npm test` for website checks. Commit the regenerated index.html with source changes.
Verify live OAuth, bot connectivity, access controls and the website on staging before
public production use.

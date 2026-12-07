# Proposal

## Why

pi-gui is meant to be an opinionated build: a fresh install should come with the MCP servers and skills we rely on. Today the Vercel, Cloudflare and OpenRouter servers and the Datadog `dd-*` skills exist only in one person's `~/.pi/agent` files, written by hand for TASK-17 and TASK-18, so nobody else gets them. On top of that, the Vercel sign-in lasts only an hour: pi asks Vercel only for the `openid` scope, so Vercel never returns a refresh token and pi cannot renew the access token. A spike confirmed that asking for `openid offline_access` returns a refresh token, and that pi then renews an expired access token without a new sign-in.

## What Changes

- pi-gui ships four MCP servers and adds them to every thread, with no `mcp.json` needed:
  - `vercel` - `https://mcp.vercel.com`, OAuth, asks for `openid offline_access` so the sign-in renews itself.
  - `cloudflare` - `https://mcp.cloudflare.com/mcp`, OAuth.
  - `openrouter` - `https://mcp.openrouter.ai/mcp`, OAuth.
  - `chrome-devtools` - Google's Chrome DevTools MCP server (`chrome-devtools-mcp`, pinned), shipped inside the app and run by the app's own Node. It drives a headless Chrome with a throwaway profile, so an agent can check changes to a web app on its own.
- All four use `deferred` exposure: their tools are found with `tool_search` instead of being declared in every thread.
- A server with the same name in the user's `mcp.json` replaces the bundled one.
- Settings > MCP servers lists the bundled servers with their live state and marks them as bundled. Sign in and Sign out work for them as they do for `mcp.json` servers, and the sidebar badge counts them.
- Each bundled server has an on/off switch in Settings. pi-gui remembers it, and every server starts switched on.
- pi-gui gets the Datadog `dd-*` skills from `pup`, which carries them inside its binary. At each start, when pup is installed, pi-gui runs `pup skills install --type skill` into a folder it owns and loads those skills in every thread, so they always match the installed pup. pi-gui does not ship pup or copies of the skills. When pup is missing or fails, a sidebar badge (like the MCP sign-in badge) says the Datadog skills need pup and opens Settings > Skills, which shows how to install it. A user's own skill with the same name replaces pup's.

## Capabilities

### New Capabilities

- `bundled-mcp-servers`: the MCP servers pi-gui ships: which they are, how threads reach them, how they show in Settings and the sidebar, sign-in and sign-out, long-lived sign-in, the remembered switch, and how a user's `mcp.json` entry overrides one.
- `bundled-skills`: the skills pi-gui provides without the user installing them, starting with the Datadog `dd-*` skills taken from pup, what happens when pup is missing, and how a user's own skill of the same name overrides one.

### Modified Capabilities

None. The `mcp-sign-in` requirements for `mcp.json` servers stay as they are. The bundled servers' Settings rows, badge and sign-in are specified in `bundled-mcp-servers`.

## Impact

- `packages/pi-sdk-driver`: a new built-in extension that registers the bundled servers. New code that reads a bundled server's state, signs in and signs out using pi's own connection and credential code. The skill folder is passed to pi's resource loader.
- `apps/desktop`: the MCP status owner merges bundled rows with the `pi mcp list` rows. Settings rows get a bundled marker and a switch. The switch state is stored in pi-gui's user data. Open threads reload when a switch changes.
- New dependency: `chrome-devtools-mcp` (Apache-2.0, about 12 MB), pinned in `apps/desktop` and unpacked from the asar so the app's Node can run it.
- New app-owned folder in pi-gui's user data for the skills pup writes. Nothing is written to `~/.pi/agent/skills`.
- Credentials still live in `mcp-auth.json` in pi's agent directory, keyed by server name and URL. A user who signed in to `vercel` with the pi CLI keeps that sign-in.
- Not covered: the terminal `pi` CLI does not see the bundled servers or skills. They are part of the pi-gui build, not of pi.

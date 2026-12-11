## 1. Test first

- [x] 1.1 In `apps/desktop/tests/helpers/scripted-openai-server.ts`, add `readonly openConnectionCount: () => number;` to `ScriptedOpenAiServer`, with the doc comment `/** Client connections to the server that are open now, including idle keep-alive ones. */`. In `startScriptedOpenAiServer`, after `createServer(...)`, keep a `Set<Socket>` (`import type { AddressInfo, Socket } from "node:net";`): on the server's `"connection"` event add the socket, and on the socket's `"close"` event delete it. Return `openConnectionCount: () => sockets.size`.
- [x] 1.2 Create `apps/desktop/tests/core/app-quit.spec.ts`. Import `readdir` and `writeFile` from `node:fs/promises`, `join` from `node:path`, `expect` and `test` from `@playwright/test`, `launchDesktop`, `makeUserDataDir`, `makeWorkspace`, `seedAgentDir`, `startThreadViaIpc` from `../helpers/electron-app`, and `startScriptedOpenAiServer` from `../helpers/scripted-openai-server`.
- [x] 1.3 In that file, add the test `"quitting with an open provider connection exits within 5 s"` with `test.setTimeout(120_000)`:
  - Start `const server = await startScriptedOpenAiServer(() => ({ text: "Quit test reply" }))`.
  - Create `userDataDir` with `makeUserDataDir()`, `agentDir = join(userDataDir, "agent")`, and a workspace with `makeWorkspace("app-quit-workspace")`.
  - Call `seedAgentDir(agentDir, { withOpenAiAuth: false, withDefaultModel: false, enabledModels: ["scripted-test/scripted"] })`.
  - Write `settings.json` and `models.json` into `agentDir` exactly as `cross-project-thread-messages.spec.ts` does (provider `scripted-test`, model `scripted`, `baseUrl: server.baseUrl`, `api: "openai-completions"`, `apiKey: "unused"`).
  - Launch with `launchDesktop(userDataDir, { agentDir, initialWorkspaces: [workspace], scrubProviderEnv: true, testMode: "background" })`.
  - Set `let closed = false;`. In `try`: get the window with `harness.firstWindow()`. Call `startThreadViaIpc(window, { prompt: "Say something", provider: "scripted-test", modelId: "scripted" })`. Expect `window.getByTestId("transcript")` to contain "Quit test reply". Then `await expect.poll(() => server.openConnectionCount()).toBeGreaterThan(0)`. Then `const started = Date.now(); closed = true; await harness.close();` and `expect(Date.now() - started).toBeLessThan(5_000)`.
  - In `finally`: `if (!closed) await harness.close();` then `await server.close();`.
- [x] 1.4 In that file, add the test `"quitting leaves no DIPS bounce-tracking database"`: create `userDataDir` with `makeUserDataDir()` and a workspace with `makeWorkspace("app-quit-dips-workspace")`. Launch with `launchDesktop(userDataDir, { initialWorkspaces: [workspace], testMode: "background" })`. Call `await harness.firstWindow()`, then `await harness.close()` (wrap the `firstWindow` call in `try`/`finally` that closes the harness once, as in 1.3). Then `expect((await readdir(userDataDir)).filter((name) => name.startsWith("DIPS"))).toEqual([])`.
- [x] 1.5 Run both scenario commands from `specs/app-quit/spec.md`. Confirm that "quitting leaves no DIPS bounce-tracking database" fails (the folder has `DIPS`). Record whether "quitting with an open provider connection exits within 5 s" passes; on an unloaded machine it is expected to pass already (design.md, spike S2).

## 2. Switch off DIPS

- [x] 2.1 In `apps/desktop/electron/main.ts`, directly after `app.setName("pi");`, add:
  ```ts
  // Chromium writes its bounce-tracking database last at shutdown; under load that held quit for up to a minute.
  const disabledFeatures = app.commandLine.getSwitchValue("disable-features");
  app.commandLine.appendSwitch(
    "disable-features",
    disabledFeatures ? `${disabledFeatures},DIPS` : "DIPS",
  );
  ```
- [x] 2.2 Run both scenario commands from `specs/app-quit/spec.md` and confirm both pass.

## 3. Drop the close-order workaround

- [x] 3.1 In `apps/desktop/tests/core/auto-title-fallback.spec.ts`, change `close` in `launchWithExtensionProvider` to `await harness.close(); await threadServer.close(); await titleServer.close();` and delete the comment `// Servers first: with open connections to them the app does not finish quitting.`
- [x] 3.2 Run `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/auto-title-fallback.spec.ts --repeat-each 8` and confirm all 16 runs pass.

## 4. Verify

- [x] 4.1 Run `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/app-lifecycle.spec.ts apps/desktop/tests/core/cross-project-thread-messages.spec.ts apps/desktop/tests/core/persistence.spec.ts` and confirm it passes.
- [x] 4.2 Run `pnpm check` and confirm it passes.

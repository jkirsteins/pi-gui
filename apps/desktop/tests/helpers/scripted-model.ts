import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { seedAgentDir } from "./electron-app";

/**
 * An agent dir whose only model is served at `baseUrl` and whose settings install no packages,
 * so a test can see exactly what pi-gui adds to a session.
 */
export async function seedScriptedModelAgentDir(
  userDataDir: string,
  baseUrl: string,
  /** Gives the model thinking levels and sets the default effort; pi turns each effort into `off` without them. */
  defaultThinkingLevel?: string,
): Promise<string> {
  const agentDir = join(userDataDir, "agent");
  await seedAgentDir(agentDir, {
    withOpenAiAuth: false,
    withDefaultModel: false,
    enabledModels: ["scripted-test/scripted"],
  });
  await writeFile(
    join(agentDir, "settings.json"),
    JSON.stringify({
      packages: [],
      defaultProvider: "scripted-test",
      defaultModel: "scripted",
      ...(defaultThinkingLevel ? { defaultThinkingLevel } : {}),
      enabledModels: ["scripted-test/scripted"],
    }),
  );
  await writeFile(
    join(agentDir, "models.json"),
    JSON.stringify({
      providers: {
        "scripted-test": {
          baseUrl,
          api: "openai-completions",
          apiKey: "unused",
          models: [{ id: "scripted", reasoning: defaultThinkingLevel !== undefined }],
        },
      },
    }),
  );
  return agentDir;
}

import { randomUUID } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { nodeExec } from "../src/exec.ts";
import { runGateCheck, type GateFile, type GateKind, type Verdict } from "../src/gate-agent.ts";
import {
  buildToPr,
  changeDir,
  designToBuild,
  merged,
  pushedState,
  reviewClear,
  type GateResult,
} from "../src/gates.ts";
import { editAllowed } from "../src/guard.ts";
import {
  parseBrief,
  resolveRole,
  roleLabel,
  sessionName,
  type Effort,
  type Role,
  type RoleTable,
} from "../src/roles.ts";
import { isStage, stageLabel, STAGES, transitionError, type Stage } from "../src/stages.ts";
import {
  findCheckout,
  readState,
  writeState,
  type Checkout,
  type TaskState,
} from "../src/state.ts";

const here = dirname(fileURLToPath(import.meta.url));
const packageRoot = resolve(here, "..");
const prompt = (name: string) =>
  readFileSync(join(packageRoot, "prompts", `${name}.md`), "utf8").trim();
const roleTable = JSON.parse(readFileSync(join(packageRoot, "roles.json"), "utf8")) as RoleTable;

const ROLE_ENTRY = "lifecycle-role";
const BACKLOG_TOOLS = ["task_create", "task_list", "task_search", "task_view", "task_edit"];

interface RoleEntry {
  role: Role;
  task?: string;
  effort?: Effort;
}

interface Place {
  checkout: Checkout;
  /** The lifecycle applies: a task worktree of a repository that uses OpenSpec. */
  active: boolean;
  /** Branch the primary checkout is on; pull requests target it. */
  base: string;
  hasBacklog: boolean;
}

function text(value: string) {
  return { content: [{ type: "text" as const, text: value }], details: {} };
}

function gateText(title: string, gate: GateResult): string {
  return gate.ok
    ? `${title}: passed.`
    : `${title}: FAILED.\n${gate.failures.map((f) => `- ${f}`).join("\n")}`;
}

function verdictText(title: string, verdict: Verdict): string {
  if (verdict.pass) return `${title}: passed.`;
  const lines = verdict.failures.map((f) => {
    const where = f.file ? ` ${f.file}${f.line ? `:${f.line}` : ""}` : "";
    return `- item ${f.item}${where}: ${f.reason}`;
  });
  return `${title}: FAILED.\n${lines.join("\n")}`;
}

function readTree(dir: string, base: string): GateFile[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return readTree(path, base);
    return entry.name.endsWith(".md")
      ? [{ path: relative(base, path), content: readFileSync(path, "utf8") }]
      : [];
  });
}

export default function lifecycle(pi: ExtensionAPI) {
  let place: Place | undefined;
  let assigned: RoleEntry | undefined;
  let briefError: string | undefined;
  let announced = false;
  let backlogRegistered = false;

  async function locate(ctx: ExtensionContext): Promise<Place | undefined> {
    const checkout = await findCheckout(ctx.cwd, nodeExec);
    if (!checkout) return undefined;
    const head = await nodeExec("git", ["rev-parse", "--abbrev-ref", "HEAD"], {
      cwd: checkout.primary,
    });
    return {
      checkout,
      active: checkout.isTaskWorktree && existsSync(join(checkout.root, "openspec", "config.yaml")),
      base: head.stdout.trim() || "main",
      hasBacklog: ["backlog/config.yml", "backlog.config.yml", ".backlog/config.yml"].some((p) =>
        existsSync(join(checkout.primary, p)),
      ),
    };
  }

  function stateOf(p: Place): TaskState {
    return readState(p.checkout.root) ?? { stage: "discuss" };
  }

  async function registerBacklog(p: Place): Promise<void> {
    if (backlogRegistered || !p.hasBacklog) return;
    backlogRegistered = true;
    // A GUI app started from the Dock has a short PATH, so resolve the binary through a login shell.
    const found = await nodeExec("bash", ["-lc", "command -v backlog"], {
      cwd: p.checkout.primary,
    });
    try {
      pi.registerMcpServer("backlog", {
        command: found.stdout.trim() || "backlog",
        args: ["mcp", "start"],
        // Pinned to the primary checkout: one shared backlog per repository, whatever worktree asks.
        env: { BACKLOG_CWD: p.checkout.primary },
        description: "Project backlog: ideas, roadmap and follow-ups as Backlog.md tasks.",
        exposure: "deferred",
        toolExposure: Object.fromEntries(BACKLOG_TOOLS.map((name) => [name, "direct"])),
      } as never);
    } catch (error) {
      console.warn("[lifecycle] backlog MCP server not registered:", error);
    }
  }

  function restoreRole(ctx: ExtensionContext): void {
    for (const entry of ctx.sessionManager.getEntries() as {
      type: string;
      customType?: string;
      data?: unknown;
    }[]) {
      if (entry.type === "custom" && entry.customType === ROLE_ENTRY && entry.data) {
        assigned = entry.data as RoleEntry;
        announced = true;
      }
    }
  }

  function nameLead(p: Place): void {
    if (assigned?.role !== "lead") return;
    const state = stateOf(p);
    if (!state.taskName) return;
    const wanted = sessionName("lead", state.taskName, state.stage);
    if (pi.getSessionName() !== wanted) pi.setSessionName(wanted);
  }

  pi.on("session_start", async (_event, ctx) => {
    place = await locate(ctx);
    restoreRole(ctx);
    if (place) await registerBacklog(place);
  });

  pi.on("input", async (event, ctx) => {
    place ??= await locate(ctx);
    if (assigned || !place?.active) return { action: "continue" as const };
    const brief = parseBrief(event.text ?? "");
    if (brief && "error" in brief) {
      briefError = brief.error;
      return { action: "continue" as const };
    }
    if (brief) {
      const target = resolveRole(brief.role, roleTable, brief.effort);
      const model = ctx.modelRegistry.find(target.provider, target.modelId);
      if (!model || !(await pi.setModel(model))) {
        briefError = `Model ${target.provider}/${target.modelId} for role ${brief.role} is not available.`;
        return { action: "continue" as const };
      }
      pi.setThinkingLevel(target.effort as never);
      pi.setSessionName(sessionName(brief.role, brief.task));
      assigned = { role: brief.role, task: brief.task, effort: target.effort };
    } else {
      // A thread the user starts in a task worktree leads that task. Its model is the user's choice.
      assigned = { role: "lead" };
      if (!readState(place.checkout.root)) writeState(place.checkout.root, { stage: "discuss" });
    }
    pi.appendEntry(ROLE_ENTRY, assigned);
    return { action: "continue" as const };
  });

  pi.on("before_agent_start", async (event, ctx) => {
    place ??= await locate(ctx);
    if (!place) return;
    const sections: string[] = [];
    const files: string[] = [];
    const add = (name: string) => {
      sections.push(prompt(name));
      files.push(`prompts/${name}.md`);
    };
    let message: string | undefined;

    if (place.active) {
      const state = stateOf(place);
      add("always");
      if (assigned) add(assigned.role);
      if (place.hasBacklog) add("backlog");
      sections.push(
        [
          "# Task state",
          `- Stage: ${state.stage}`,
          `- Task: ${state.taskName ?? assigned?.task ?? "(not named yet)"}`,
          `- OpenSpec change: ${state.change ? `openspec/changes/${state.change}/` : "(not created yet)"}`,
          `- Worktree: ${place.checkout.root}`,
          `- Pull requests target base branch \`${place.base}\` of the repository \`gh repo set-default --view\` prints. Always pass \`--base ${place.base}\`.`,
        ].join("\n"),
      );
      if (briefError) {
        sections.push(
          `# Brief problem\n${briefError}\nThis thread kept its current model. Do no task work. Report this problem to your parent thread with send_message_to_thread and stop.`,
        );
        message = `Lifecycle: ${briefError} This thread kept its current model.`;
      } else if (assigned && !announced) {
        const label = roleLabel(assigned.role);
        const model = ctx.model ? `${ctx.model.provider}/${ctx.model.id}` : "unknown model";
        message = `Lifecycle: role ${label}, model ${model}, effort ${ctx.thinkingLevel ?? "default"}, stage ${stageLabel(state.stage)}. Instructions in force: ${files.join(", ")}.`;
      }
      nameLead(place);
      if (ctx.hasUI) ctx.ui.setStatus("lifecycle", `Stage: ${stageLabel(state.stage)}`);
    } else if (
      !place.checkout.isTaskWorktree &&
      existsSync(join(place.checkout.root, "openspec", "config.yaml"))
    ) {
      add("passive");
      if (place.hasBacklog) add("backlog");
    } else if (place.hasBacklog) {
      add("backlog");
    }
    if (sections.length === 0) return;
    announced = announced || Boolean(message);
    return {
      systemPrompt: `${event.systemPrompt}\n\n${sections.join("\n\n")}`,
      ...(message ? { message: { customType: "lifecycle", content: message, display: true } } : {}),
    };
  });

  pi.on("tool_call", async (event, ctx) => {
    if (event.toolName !== "edit" && event.toolName !== "write") return;
    place ??= await locate(ctx);
    if (!place?.active) return;
    const path = (event.input as { path?: unknown } | undefined)?.path;
    if (typeof path !== "string") return;
    const stage = stateOf(place).stage;
    if (editAllowed(stage, resolve(ctx.cwd, path), place.checkout.root)) return;
    return {
      block: true,
      reason: `Stage is ${stage}: only openspec/, backlog/ and .pi/task/ can be edited before the design is approved. Finish the design, then call set_stage with stage "build".`,
    };
  });

  async function gateAgent(
    ctx: ExtensionContext,
    kind: GateKind,
    files: GateFile[],
  ): Promise<Verdict> {
    const target = resolveRole("gate", roleTable);
    return runGateCheck(kind, files, async (question) => {
      const model = ctx.modelRegistry.find(target.provider, target.modelId);
      if (!model) throw new Error(`model ${target.provider}/${target.modelId} is not available`);
      const response = await ctx.modelRegistry.complete(
        model,
        {
          messages: [
            {
              role: "user" as const,
              content: [{ type: "text" as const, text: question }],
              timestamp: Date.now(),
            },
          ],
        },
        {
          reasoningEffort: target.effort,
          cacheRetention: "none",
          sessionId: randomUUID(),
        } as never,
      );
      return response.content
        .filter((c): c is { type: "text"; text: string } => c.type === "text")
        .map((c) => c.text)
        .join("\n");
    });
  }

  /** The script part of the gate into `stage`. Returns undefined when that step has no gate. */
  async function scriptGate(
    p: Place,
    stage: Stage,
    state: TaskState,
  ): Promise<GateResult | undefined> {
    const root = p.checkout.root;
    const needChange = (): GateResult => ({
      ok: false,
      failures: ['No OpenSpec change is set. Pass "change" to set_stage.'],
    });
    switch (stage) {
      case "build":
        return state.change ? designToBuild(root, state.change, nodeExec) : needChange();
      case "pr":
        return state.change ? buildToPr(root, state.change, nodeExec) : needChange();
      case "review":
        return pushedState(root, nodeExec);
      case "monitor": {
        const review = reviewClear(root);
        const pushed = await pushedState(root, nodeExec);
        return { ok: review.ok && pushed.ok, failures: [...review.failures, ...pushed.failures] };
      }
      case "done":
        return merged(root, nodeExec);
      default:
        return undefined;
    }
  }

  const stageParam = { type: "string", enum: [...STAGES], description: "The stage to move to." };

  pi.registerTool({
    name: "check_gate",
    label: "Check gate",
    description:
      "Run the script checks of the gate into a stage without changing the stage. Use it to see what still fails before calling set_stage.",
    parameters: { type: "object", properties: { stage: stageParam }, required: ["stage"] } as never,
    async execute(_id, params, _signal, _onUpdate, ctx) {
      place ??= await locate(ctx);
      if (!place?.active) return text("The task lifecycle is not active in this folder.");
      const stage = (params as { stage?: unknown }).stage;
      if (!isStage(stage)) return text(`Unknown stage. Stages: ${STAGES.join(", ")}.`);
      const gate = await scriptGate(place, stage, stateOf(place));
      if (!gate) return text(`The step into ${stage} has no script gate.`);
      return text(
        `${gateText(`Gate into ${stage}`, gate)}\nThe independent checklist check and the user's approval run only in set_stage.`,
      );
    },
  });

  pi.registerTool({
    name: "set_stage",
    label: "Set stage",
    description:
      "Move the task to another lifecycle stage. Runs that step's gate first and refuses when the gate fails. Only the task lead may call it.",
    parameters: {
      type: "object",
      properties: {
        stage: stageParam,
        task_name: {
          type: "string",
          description:
            "Short task name, shown in thread titles. Required once, when leaving discuss.",
        },
        change: {
          type: "string",
          description: "OpenSpec change name (kebab-case folder under openspec/changes/).",
        },
      },
      required: ["stage"],
    } as never,
    async execute(_id, params, _signal, _onUpdate, ctx) {
      place ??= await locate(ctx);
      if (!place?.active) return text("The task lifecycle is not active in this folder.");
      if (assigned?.role !== "lead")
        return text("Only the task lead changes the stage. Report to your parent thread instead.");
      const input = params as { stage?: unknown; task_name?: unknown; change?: unknown };
      if (!isStage(input.stage)) return text(`Unknown stage. Stages: ${STAGES.join(", ")}.`);
      const target = input.stage;
      const root = place.checkout.root;
      const current = stateOf(place);
      const next: TaskState = {
        ...current,
        ...(typeof input.task_name === "string" && input.task_name.trim()
          ? { taskName: input.task_name.trim() }
          : {}),
        ...(typeof input.change === "string" && input.change.trim()
          ? { change: input.change.trim() }
          : {}),
      };
      const skip = transitionError(current.stage, target);
      if (skip) return text(skip);
      if (!next.taskName) return text('The task has no name yet. Pass "task_name".');

      const forward = STAGES.indexOf(target) > STAGES.indexOf(current.stage);
      const report: string[] = [];
      if (forward) {
        const gate = await scriptGate(place, target, next);
        if (gate) {
          report.push(gateText(`Script gate into ${target}`, gate));
          if (!gate.ok) return text(`${report.join("\n")}\nStage stays ${current.stage}.`);
        }
        if (target === "build" && next.change) {
          const dir = changeDir(root, next.change);
          const verdict = await gateAgent(ctx, "design", readTree(dir, root));
          report.push(verdictText("Independent design check", verdict));
          if (!verdict.pass) return text(`${report.join("\n")}\nStage stays ${current.stage}.`);
          const approved = await ctx.ui.confirm(
            `Approve design: ${next.taskName}`,
            `The change openspec/changes/${next.change}/ passed its checks. Approve it to start building?`,
          );
          if (!approved)
            return text(
              `${report.join("\n")}\nThe user did not approve the design. Stage stays ${current.stage}. Ask what to change.`,
            );
          report.push("The user approved the design.");
        }
        if (target === "pr" && next.change) {
          const diff = await nodeExec("git", ["diff", "--stat", `origin/${place.base}...HEAD`], {
            cwd: root,
          });
          const proposal = join(changeDir(root, next.change), "proposal.md");
          const files: GateFile[] = [
            {
              path: relative(root, proposal),
              content: existsSync(proposal) ? readFileSync(proposal, "utf8") : "(missing)",
            },
            { path: "git diff --stat", content: diff.stdout || diff.stderr },
          ];
          const verdict = await gateAgent(ctx, "scope", files);
          report.push(verdictText("Independent scope check", verdict));
          if (!verdict.pass) return text(`${report.join("\n")}\nStage stays ${current.stage}.`);
        }
      }
      writeState(root, { ...next, stage: target });
      nameLead(place);
      if (ctx.hasUI) ctx.ui.setStatus("lifecycle", `Stage: ${stageLabel(target)}`);
      report.push(`Stage is now ${target}.`);
      return text(report.join("\n"));
    },
  });
}

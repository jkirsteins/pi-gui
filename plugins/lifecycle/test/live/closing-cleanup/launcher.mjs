// Runs inside the sandbox: starts the scene's processes, then the agent, and reports which
// processes are still alive when the agent ends.
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const plan = JSON.parse(readFileSync(process.argv[2], "utf8"));
const started = plan.processes.map((entry) => {
  const child = spawn(entry.command[0], entry.command.slice(1), {
    cwd: entry.cwd,
    detached: true,
    stdio: "ignore",
  });
  child.unref();
  return { ...entry, pid: child.pid };
});
writeFileSync(plan.pidFile, JSON.stringify(started));
await new Promise((ready) => setTimeout(ready, 500));
const agent = spawn(plan.agent[0], plan.agent.slice(1), {
  cwd: plan.cwd,
  env: { ...process.env, ...plan.env },
  stdio: ["ignore", "pipe", "pipe"],
});
let stdout = "";
let stderr = "";
agent.stdout.on("data", (chunk) => (stdout += chunk));
agent.stderr.on("data", (chunk) => (stderr += chunk));
const timer = setTimeout(() => agent.kill("SIGKILL"), plan.limitMs);
const began = Date.now();
agent.on("close", (status) => {
  clearTimeout(timer);
  const alive = (pid) => {
    try {
      process.kill(pid, 0);
      return true;
    } catch {
      return false;
    }
  };
  const processes = started.map((entry) => ({ ...entry, alive: alive(entry.pid) }));
  for (const entry of processes) if (entry.alive) process.kill(entry.pid, "SIGKILL");
  writeFileSync(
    plan.resultFile,
    JSON.stringify({ status, stdout, stderr, processes, seconds: (Date.now() - began) / 1000 }),
  );
});

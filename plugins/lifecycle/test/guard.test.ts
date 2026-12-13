import assert from "node:assert/strict";
import { test } from "node:test";
import { join } from "node:path";
import { editAllowed } from "../src/guard.ts";
import { planPath, taskDir } from "../src/state.ts";

const root = "/repo/wt";
const ALL_ROLES = ["lead", "designer", "implementer", "reviewer", "babysitter", undefined] as const;

test("before approval, code inside the worktree cannot be edited", () => {
  for (const role of ALL_ROLES) {
    assert.equal(editAllowed("discuss", "/repo/wt/src/a.ts", root, role), false, String(role));
    assert.equal(editAllowed("design", "/repo/wt/src/a.ts", root, role), false, String(role));
    assert.equal(editAllowed("design", "/repo/wt/package.json", root, role), false, String(role));
  }
});

test("before approval, the spec, backlog and task state can be edited", () => {
  assert.equal(editAllowed("design", "/repo/wt/openspec/changes/x/proposal.md", root), true);
  assert.equal(editAllowed("design", "/repo/wt/backlog/tasks/task-1.md", root), true);
  assert.equal(
    editAllowed("design", "/repo/wt/.pi-gui/bundled-plugins/lifecycle/notes.md", root),
    true,
  );
});

test("a folder that merely starts with an allowed name is not allowed", () => {
  for (const role of ALL_ROLES) {
    assert.equal(
      editAllowed("design", "/repo/wt/openspec-extra/a.ts", root, role),
      false,
      String(role),
    );
  }
});

test("scratch files outside the worktree are allowed, so spikes can run before design", () => {
  for (const role of ["designer", "implementer", undefined] as const) {
    assert.equal(editAllowed("design", "/tmp/spike/a.ts", root, role), true, String(role));
  }
});

test("from build onwards everything can be edited", () => {
  for (const stage of ["build", "pr", "review", "monitor", "done"] as const) {
    for (const role of ["implementer", "reviewer", "babysitter", undefined] as const) {
      assert.equal(editAllowed(stage, "/repo/wt/src/a.ts", root, role), true, `${stage} ${role}`);
    }
  }
});

test("the task state file can never be edited directly, at any stage", () => {
  for (const stage of ["discuss", "design", "build", "review", "done"] as const) {
    assert.equal(
      editAllowed(stage, "/repo/wt/.pi-gui/bundled-plugins/lifecycle/state.json", root),
      false,
      stage,
    );
  }
  for (const stage of ["discuss", "design", "build", "review", "done"] as const) {
    for (const name of ["state.json", "workers.json", "checks.json"]) {
      assert.equal(
        editAllowed(stage, `/repo/wt/.pi/task/${name}`, root),
        false,
        `${stage} ${name}`,
      );
    }
  }
  assert.equal(
    editAllowed("design", "/repo/wt/.pi-gui/bundled-plugins/lifecycle/review-log.md", root),
    true,
  );
});

test("the lead cannot edit any file at any stage, inside or outside the worktree", () => {
  const paths = [
    "/repo/wt/openspec/changes/x/proposal.md",
    "/repo/wt/backlog/tasks/task-1.md",
    "/repo/wt/.pi-gui/bundled-plugins/lifecycle/review-log.md",
    "/repo/wt/src/a.ts",
    "/tmp/spike/a.ts",
  ];
  for (const stage of ["discuss", "design", "build", "pr", "review", "monitor", "done"] as const) {
    for (const path of paths) {
      assert.equal(editAllowed(stage, path, root, "lead"), false, `${stage} ${path}`);
    }
  }
});

test("the designer can edit only openspec/ in the worktree, at every stage", () => {
  for (const stage of ["discuss", "design", "build", "pr", "review", "monitor", "done"] as const) {
    assert.equal(
      editAllowed(stage, "/repo/wt/openspec/changes/x/proposal.md", root, "designer"),
      true,
      stage,
    );
    assert.equal(editAllowed(stage, "/tmp/spike/a.ts", root, "designer"), true, stage);
    assert.equal(editAllowed(stage, "/repo/wt/src/a.ts", root, "designer"), false, stage);
    assert.equal(
      editAllowed(stage, "/repo/wt/backlog/tasks/task-1.md", root, "designer"),
      false,
      stage,
    );
    assert.equal(
      editAllowed(
        stage,
        "/repo/wt/.pi-gui/bundled-plugins/lifecycle/review-log.md",
        root,
        "designer",
      ),
      false,
      stage,
    );
    assert.equal(
      editAllowed(stage, "/repo/wt/.pi-gui/bundled-plugins/lifecycle/state.json", root, "designer"),
      false,
      stage,
    );
    assert.equal(
      editAllowed(stage, "/repo/wt/openspec-extra/a.ts", root, "designer"),
      false,
      stage,
    );
  }
});

test("other roles and threads without a role keep the stage rules", () => {
  for (const role of ["implementer", "reviewer", "babysitter", undefined] as const) {
    assert.equal(editAllowed("design", "/repo/wt/src/a.ts", root, role), false, String(role));
    assert.equal(editAllowed("design", "/repo/wt/openspec/a.md", root, role), true, String(role));
    assert.equal(editAllowed("design", "/tmp/spike/a.ts", root, role), true, String(role));
    assert.equal(editAllowed("build", "/repo/wt/src/a.ts", root, role), true, String(role));
  }
});

test("the worker record can never be edited directly, at any stage", () => {
  for (const stage of ["discuss", "design", "build", "review", "done"] as const) {
    assert.equal(
      editAllowed(stage, "/repo/wt/.pi-gui/bundled-plugins/lifecycle/workers.json", root),
      false,
      stage,
    );
  }
});

test("in a Plan task the designer may edit the plan file and nothing else in the task folder", () => {
  const plan = planPath(root);
  const review = join(taskDir(root), "review-log.md");
  assert.equal(editAllowed("design", plan, root, "designer", "plan"), true);
  assert.equal(editAllowed("design", review, root, "designer", "plan"), false);
  assert.equal(editAllowed("design", plan, root, "designer"), false);
  assert.equal(editAllowed("design", review, root, "designer"), false);
  assert.equal(editAllowed("design", "/repo/wt/src/a.ts", root, "designer", "plan"), false);
});

test("after approval the designer may edit the change's specs only in review, and may always write a fix plan", () => {
  const spec = "/repo/wt/openspec/changes/x/specs/a/spec.md";
  const stages = ["discuss", "design", "build", "pr", "review", "monitor", "done"] as const;
  for (const stage of stages) {
    const frozen = !["discuss", "design", "review"].includes(stage);
    assert.equal(editAllowed(stage, spec, root, "designer"), !frozen, stage);
    if (stage === "discuss" || stage === "design") continue;
    assert.equal(
      editAllowed(stage, "/repo/wt/openspec/changes/x/tasks.md", root, "designer"),
      true,
    );
    assert.equal(
      editAllowed(stage, "/repo/wt/openspec/changes/x/design.md", root, "designer"),
      true,
    );
    assert.equal(
      editAllowed(
        stage,
        "/repo/wt/openspec/changes/archive/2026-01-01-x/specs/a/spec.md",
        root,
        "designer",
      ),
      true,
    );
    assert.equal(editAllowed(stage, planPath(root), root, "designer", "plan"), true);
    if (frozen) {
      assert.equal(
        editAllowed(stage, "/repo/wt/openspec/CHANGES/x/SPECS/a/spec.md", root, "designer"),
        false,
        stage,
      );
    }
  }
  for (const role of ["implementer", "reviewer", "babysitter", undefined] as const) {
    assert.equal(editAllowed("review", spec, root, role), true, String(role));
  }
});

test("the check ledger can never be edited directly, at any stage", () => {
  const stages = ["discuss", "design", "build", "pr", "review", "monitor", "done"] as const;
  for (const stage of stages) {
    for (const role of ALL_ROLES) {
      assert.equal(
        editAllowed(stage, "/repo/wt/.pi-gui/bundled-plugins/lifecycle/checks.json", root, role),
        false,
        `${stage} ${String(role)}`,
      );
    }
  }
});

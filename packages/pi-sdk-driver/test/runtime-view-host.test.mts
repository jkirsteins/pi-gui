import assert from "node:assert/strict";
import test from "node:test";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { defineFacet } from "@earendil-works/chord";
import type { DesktopViewDeclaration } from "@pi-gui/extension-ui";
import type { SessionRef } from "@pi-gui/session-driver";
import {
  createRuntimeViewHost,
  type WireDesktopExtensionRuntime,
} from "../dist/process/runtime-view-host.js";

setFlagsFromString("--expose-gc");
const gc = runInNewContext("gc") as () => void;

const UNKNOWN = "Desktop view declaration is unknown";
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function collect(): Promise<void> {
  await sleep(20);
  for (let i = 0; i < 5; i += 1) {
    gc();
    await sleep(10);
  }
}

function setup() {
  const changes: WireDesktopExtensionRuntime[] = [];
  const disposed: string[] = [];
  const services = {
    config: {},
    callMain: async (method: string, params: unknown[]) => {
      if (method === "views.changed") changes.push(params[0] as WireDesktopExtensionRuntime);
      return undefined;
    },
    notifyMain: () => undefined,
  } as never;
  const { observer, handlers, pendingRemovals } = createRuntimeViewHost(services);

  let release: () => void = () => undefined;
  const declare = (
    id: string,
    deferFirst = false,
  ): { declaration: DesktopViewDeclaration; ref: WeakRef<DesktopViewDeclaration> } => {
    let deferred = false;
    const declaration: DesktopViewDeclaration = {
      id,
      title: id,
      source: `test:${id}`,
      frontend: "frontend.html",
      backend: () =>
        defineFacet({
          id: `backend-${id}`,
          setup(env) {
            if (deferFirst && !deferred) {
              deferred = true;
              env.onActivate(
                () =>
                  new Promise<void>((resolve) => {
                    release = resolve;
                  }),
              );
            }
            env.own(() => {
              disposed.push(id);
            });
          },
        }),
    };
    return { declaration, ref: new WeakRef(declaration) };
  };
  const declarationIdOf = (id: string): string => {
    const found = changes.at(-1)?.declarations.find((entry) => entry.id === id);
    assert.ok(found, `declaration ${id} was published`);
    return found.declarationId;
  };
  const activateById = (generation: string, declarationId: string) =>
    handlers["views.activate"]!(
      [undefined, generation, declarationId],
      new AbortController().signal,
    );
  const activate = (generation: string, id: string) =>
    activateById(generation, declarationIdOf(id));
  return {
    observer,
    handlers,
    pendingRemovals,
    changes,
    disposed,
    declare,
    declarationIdOf,
    activate,
    activateById,
    releaseFirst: () => release(),
  };
}

const targetOf = (name: string): SessionRef =>
  ({ workspaceId: "w", sessionId: name }) as SessionRef;

await test("unregistering a view releases its declaration and backend", async () => {
  const { observer, disposed, declare, declarationIdOf, activate, activateById } = setup();
  const target = targetOf("t1");
  const publish = (list: DesktopViewDeclaration[]) =>
    observer.onChanged({ target, generation: "g1", extensions: [], declarations: list });
  const a = declare("view-a");
  const bRef = await (async () => {
    const b = declare("view-b");
    await publish([a.declaration, b.declaration]);
    await activate("g1", "view-b");
    return b.ref;
  })();
  const bId = declarationIdOf("view-b");
  await publish([a.declaration]);
  await collect();

  assert.deepEqual(disposed, ["view-b"]);
  assert.equal(bRef.deref(), undefined, "B declaration was collected");
  await assert.rejects(activateById("g1", bId), new RegExp(UNKNOWN));
  await activate("g1", "view-a");
});

for (const invalidateFirst of [true, false]) {
  await test(`repeated reloads do not grow the held declarations (invalidate first: ${invalidateFirst})`, async () => {
    const { observer, disposed, declare, activate } = setup();
    const target = targetOf("t1");
    const refs: WeakRef<DesktopViewDeclaration>[] = [];
    const reload = async (n: number) => {
      const view = declare(`view-${n}`);
      refs.push(view.ref);
      if (invalidateFirst && n > 0)
        await observer.onInvalidated({ target, generation: `g${n - 1}` });
      await observer.onChanged({
        target,
        generation: `g${n}`,
        extensions: [],
        declarations: [view.declaration],
      });
      await activate(`g${n}`, `view-${n}`);
    };
    for (let n = 0; n < 20; n += 1) await reload(n);
    await collect();

    assert.equal(refs.filter((ref) => ref.deref()).length, 1);
    assert.ok(refs[19]!.deref());
    assert.deepEqual(
      [...disposed].sort(),
      Array.from({ length: 19 }, (_, n) => `view-${n}`).sort(),
    );
  });
}

await test("invalidating a generation releases its declarations", async () => {
  const { observer, disposed, declare, declarationIdOf, activate, activateById } = setup();
  const first = targetOf("t1");
  const second = targetOf("t2");
  const publishFirst = async () => {
    const view = declare("view-one");
    await observer.onChanged({
      target: first,
      generation: "g1",
      extensions: [],
      declarations: [view.declaration],
    });
    await activate("g1", "view-one");
    return view.ref;
  };
  const firstRef = await publishFirst();
  const firstId = declarationIdOf("view-one");
  const other = declare("view-two");
  await observer.onChanged({
    target: second,
    generation: "g2",
    extensions: [],
    declarations: [other.declaration],
  });
  await activate("g2", "view-two");

  await observer.onInvalidated({ target: first, generation: "g1" });
  await collect();

  assert.deepEqual(disposed, ["view-one"]);
  assert.equal(firstRef.deref(), undefined);
  await assert.rejects(activateById("g1", firstId), new RegExp(UNKNOWN));
  await activate("g2", "view-two");
});

const signal = new AbortController().signal;

await test("a connect waiting on a host does not survive the view's unregister", async () => {
  const { observer, handlers, declare, declarationIdOf, activate } = setup();
  const target = targetOf("t1");
  const view = declare("view-a");
  await observer.onChanged({
    target,
    generation: "g1",
    extensions: [],
    declarations: [view.declaration],
  });
  await activate("g1", "view-a");
  const id = declarationIdOf("view-a");
  const connect = handlers["views.connect"]!(["c1", "g1", id], signal);
  const settled = connect instanceof Promise ? connect : Promise.resolve(connect);
  const result = settled.then(
    () => undefined,
    (error: unknown) => error,
  );
  await observer.onChanged({ target, generation: "g1", extensions: [], declarations: [] });
  const error = await result;
  assert.match(
    String((error as Error | undefined)?.message),
    /Desktop view backend is unavailable/,
  );
  await assert.rejects(
    Promise.resolve(handlers["views.receive"]!(["c1", {}], signal)),
    /Desktop view connection is unavailable/,
  );
});

await test("re-registering the same declaration object gives it a new id and a working backend", async () => {
  const { observer, handlers, disposed, changes, declare, activateById, releaseFirst } = setup();
  const target = targetOf("t1");
  const publish = (list: DesktopViewDeclaration[]) =>
    observer.onChanged({ target, generation: "g1", extensions: [], declarations: list });
  const declaration = declare("view-a", true);
  await publish([declaration.declaration]);
  const id1 = changes.at(-1)!.declarations[0]!.declarationId;
  const first = Promise.resolve(activateById("g1", id1));
  await sleep(5);
  await publish([]);
  await publish([declaration.declaration]);
  const id2 = changes.at(-1)!.declarations[0]!.declarationId;
  releaseFirst();
  await first.catch(() => undefined);
  assert.notEqual(id2, id1);
  await activateById("g1", id2);
  await Promise.resolve(handlers["views.connect"]!(["c2", "g1", id2], signal));
  await collect();
  assert.deepEqual(disposed, ["view-a"]);
});

await test("a removed view leaves no pending removal behind", async () => {
  const { observer, handlers, pendingRemovals, activateById, changes } = setup();
  const target = targetOf("t1");
  const generation = "g1";
  const publish = (list: DesktopViewDeclaration[]) =>
    observer.onChanged({ target, generation, extensions: [], declarations: list });
  const view = (
    id: string,
    backend: () => ReturnType<typeof defineFacet>,
  ): DesktopViewDeclaration => ({
    id,
    title: id,
    source: `test:${id}`,
    frontend: "frontend.html",
    backend,
  });
  const idOf = (id: string): string => {
    const found = changes.at(-1)?.declarations.find((entry) => entry.id === id);
    assert.ok(found, `declaration ${id} was published`);
    return found.declarationId;
  };

  for (let n = 0; n < 10; n += 1) {
    const failing = view(`failing-${n}`, () =>
      defineFacet({
        id: `failing-backend-${n}`,
        setup() {
          throw new Error("fixture activation failed");
        },
      }),
    );
    await publish([failing]);
    await assert.rejects(activateById(generation, idOf(failing.id)), /fixture activation failed/);
    await publish([]);
  }
  await sleep(20);
  assert.equal(pendingRemovals(), 0);

  const broken = view("broken-disposal", () =>
    defineFacet({
      id: "broken-disposal-backend",
      setup(env) {
        env.own(() => {
          throw new Error("fixture disposal failed");
        });
      },
    }),
  );
  await publish([broken]);
  const brokenId = idOf(broken.id);
  await activateById(generation, brokenId);
  await publish([]);
  await sleep(20);
  assert.equal(pendingRemovals(), 1);
  await assert.rejects(
    handlers["views.dispose"]!([generation, brokenId], new AbortController().signal),
    /fixture disposal failed/,
  );
  assert.equal(pendingRemovals(), 0);
});

await test("a disposal error survives an invalidation until main collects it", async () => {
  const { observer, handlers, pendingRemovals, activateById, changes } = setup();
  const target = targetOf("t1");
  const generation = "g1";
  let started!: () => void;
  const startedPromise = new Promise<void>((resolve) => {
    started = resolve;
  });
  let open!: () => void;
  const gate = new Promise<void>((resolve) => {
    open = resolve;
  });
  const declaration: DesktopViewDeclaration = {
    id: "late",
    title: "late",
    source: "test:late",
    frontend: "frontend.html",
    backend: () =>
      defineFacet({
        id: "late-backend",
        setup(env) {
          env.onActivate(() => {
            started();
            return gate;
          });
          env.own(() => {
            throw new Error("fixture disposal failed");
          });
        },
      }),
  };
  await observer.onChanged({ target, generation, extensions: [], declarations: [declaration] });
  const id = changes.at(-1)!.declarations.find((entry) => entry.id === "late")!.declarationId;
  const activation = activateById(generation, id);
  await startedPromise;
  await observer.onChanged({ target, generation, extensions: [], declarations: [] });
  await observer.onInvalidated({ target, generation });
  open();
  await activation;
  await assert.rejects(
    handlers["views.dispose"]!([generation, id], new AbortController().signal),
    /fixture disposal failed/,
  );
  assert.equal(pendingRemovals(), 0);
});

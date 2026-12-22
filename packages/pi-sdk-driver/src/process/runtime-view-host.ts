import { randomUUID } from "node:crypto";
import { createFacetHost, type FacetHost } from "@earendil-works/chord";
import type { DesktopViewDeclaration } from "@pi-gui/extension-ui";
import { createChordServerConnection } from "@pi-gui/extension-ui/transport";
import type { SessionRef } from "@pi-gui/session-driver";
import type { PiDesktopExtensionObserver } from "../desktop-extension-bridge.js";
import type { RuntimeHostServices, RuntimeRequestHandler } from "./runtime-host.js";

/** A declaration as it crosses the boundary: no backend function, a string `frontend`. */
export interface WireViewDeclaration {
  readonly declarationId: string;
  readonly id: string;
  readonly title: string;
  readonly source: string;
  readonly frontend: string;
}

export interface WireDesktopExtensionRuntime {
  readonly target: SessionRef;
  readonly generation: string;
  readonly extensions: readonly { readonly resolvedPath: string }[];
  readonly declarations: readonly WireViewDeclaration[];
}

interface ConnectionEntry {
  readonly transport: ReturnType<typeof createChordServerConnection>;
  readonly hostKey: string;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * The runtime side of extension views: it keeps the declarations with their backend functions,
 * runs the backends, and owns each frame connection's Chord server. Main only relays.
 */
export function createRuntimeViewHost(services: RuntimeHostServices): {
  observer: PiDesktopExtensionObserver;
  handlers: Record<string, RuntimeRequestHandler>;
  pendingRemovals: () => number;
} {
  const generations = new Map<
    string,
    { readonly target: SessionRef; declarations: Map<string, DesktopViewDeclaration> }
  >();
  const hosts = new Map<string, Promise<FacetHost>>();
  const connections = new Map<string, ConnectionEntry>();

  const hostKeyOf = (generation: string, id: string): string => `${generation}:${id}`;
  const removedDisposals = new Map<string, Promise<void>>();

  const disposeHost = async (key: string): Promise<void> => {
    const host = hosts.get(key);
    hosts.delete(key);
    for (const [connectionId, entry] of [...connections]) {
      if (entry.hostKey !== key) continue;
      connections.delete(connectionId);
      entry.transport.close("Desktop view was closed");
    }
    if (host) await (await host.catch(() => undefined))?.dispose();
  };

  const disposeGeneration = async (generation: string): Promise<void> => {
    const prefix = `${generation}:`;
    await Promise.allSettled(
      [...hosts.keys()].filter((key) => key.startsWith(prefix)).map(disposeHost),
    );
  };

  const releaseGeneration = (generation: string): void => {
    generations.delete(generation);
    for (const key of [...removedDisposals.keys()]) {
      if (key.startsWith(`${generation}:`)) removedDisposals.delete(key);
    }
    void disposeGeneration(generation).catch(() => undefined);
  };

  const observer: PiDesktopExtensionObserver = {
    async onChanged(runtime) {
      for (const [generation, entry] of [...generations]) {
        if (
          generation !== runtime.generation &&
          entry.target.workspaceId === runtime.target.workspaceId &&
          entry.target.sessionId === runtime.target.sessionId
        ) {
          releaseGeneration(generation);
        }
      }
      const previous = generations.get(runtime.generation)?.declarations;
      const previousIds = new Map(
        [...(previous ?? [])].map(([id, declaration]) => [declaration, id]),
      );
      const current = new Map<string, DesktopViewDeclaration>();
      for (const declaration of runtime.declarations) {
        current.set(previousIds.get(declaration) ?? randomUUID(), declaration);
      }
      const wireIds = new Map([...current].map(([id, declaration]) => [declaration, id]));
      for (const id of previous?.keys() ?? []) {
        if (current.has(id)) continue;
        const key = hostKeyOf(runtime.generation, id);
        if (!hosts.has(key)) continue;
        const disposal = disposeHost(key);
        removedDisposals.set(key, disposal);
        disposal.then(
          () => {
            if (removedDisposals.get(key) === disposal) removedDisposals.delete(key);
          },
          () => undefined,
        );
      }
      generations.set(runtime.generation, { target: runtime.target, declarations: current });
      const payload: WireDesktopExtensionRuntime = {
        target: runtime.target,
        generation: runtime.generation,
        extensions: runtime.extensions.map(({ resolvedPath }) => ({ resolvedPath })),
        declarations: runtime.declarations.map((declaration) => ({
          declarationId: wireIds.get(declaration)!,
          id: declaration.id,
          title: declaration.title,
          source: declaration.source,
          frontend:
            typeof declaration.frontend === "string"
              ? declaration.frontend
              : declaration.frontend.href,
        })),
      };
      await services.callMain("views.changed", [payload]);
    },
    async onInvalidated({ target, generation }) {
      // A stalled backend must not hold back the invalidation: revoke first, clean up after.
      releaseGeneration(generation);
      await services.callMain("views.invalidated", [target, generation]);
    },
  };

  const handlers: Record<string, RuntimeRequestHandler> = {
    "views.activate": async ([, generation, id]) => {
      const declaration = generations.get(generation as string)?.declarations.get(id as string);
      if (!declaration) throw new Error("Desktop view declaration is unknown");
      const key = hostKeyOf(generation as string, id as string);
      if (!hosts.has(key)) {
        hosts.set(
          key,
          createFacetHost({
            facets: [declaration.backend()],
            onError: (error) =>
              services.notifyMain("views.diagnostic", [declaration.source, messageOf(error)]),
          }),
        );
      }
      await hosts.get(key);
      return undefined;
    },
    "views.dispose": async ([generation, id]) => {
      const key = hostKeyOf(generation as string, id as string);
      const removed = removedDisposals.get(key);
      removedDisposals.delete(key);
      await Promise.all([removed, disposeHost(key)]);
      return undefined;
    },
    "views.connect": async ([connectionId, generation, id]) => {
      const key = hostKeyOf(generation as string, id as string);
      const pending = hosts.get(key);
      const host = await pending;
      if (!host || hosts.get(key) !== pending)
        throw new Error("Desktop view backend is unavailable");
      const transport = createChordServerConnection({
        provider: host.services,
        send: (message) => services.notifyMain("views.message", [connectionId, message]),
        onError: (error) => {
          services.notifyMain("views.connectionError", [connectionId, messageOf(error)]);
        },
      });
      connections.set(connectionId as string, { transport, hostKey: key });
      return undefined;
    },
    "views.receive": async ([connectionId, message]) => {
      const entry = connections.get(connectionId as string);
      if (!entry) throw new Error("Desktop view connection is unavailable");
      await entry.transport.receive(message);
      return undefined;
    },
    "views.close": ([connectionId, reason]) => {
      const entry = connections.get(connectionId as string);
      connections.delete(connectionId as string);
      entry?.transport.close(reason as string);
      return undefined;
    },
  };

  return { observer, handlers, pendingRemovals: () => removedDisposals.size };
}

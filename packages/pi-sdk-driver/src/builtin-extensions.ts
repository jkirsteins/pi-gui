import type { ExtensionFactory, InlineExtension } from "@earendil-works/pi-coding-agent";

/** A pi-gui-owned pi extension that users can switch off in Settings. */
export interface BuiltinExtension {
  /** Stable id; pi reports the loaded extension at `<inline:name>`. */
  readonly name: string;
  readonly displayName: string;
  readonly description?: string;
  /** Inline code. A built-in that ships as a package gives `extensionPath` instead. */
  readonly factory?: ExtensionFactory;
  /** Entry file pi loads by path, as it loads a user's package. */
  readonly extensionPath?: string;
  /** Folders of skills the built-in ships. Sessions get them only while the built-in is on. */
  readonly skillPaths?: readonly string[];
}

export type BuiltinExtensionEnabled = (name: string) => boolean;

export function builtinExtensionPath(name: string): string {
  return `<inline:${name}>`;
}

export function findBuiltinExtension(
  builtins: readonly BuiltinExtension[],
  path: string,
): BuiltinExtension | undefined {
  return builtins.find(
    (builtin) => builtin.extensionPath === path || builtinExtensionPath(builtin.name) === path,
  );
}

/**
 * Pi runs inline factories again on every reload, so checking the preference inside the factory
 * lets an open session drop or regain a built-in's tools and skills on its next reload.
 */
export function gatedBuiltinExtensions(
  builtins: readonly BuiltinExtension[],
  isEnabled: BuiltinExtensionEnabled,
): InlineExtension[] {
  return builtins.flatMap(({ name, factory, skillPaths }) =>
    factory
      ? [
          {
            name,
            factory: (pi) => {
              if (!isEnabled(name)) return undefined;
              if (skillPaths?.length) {
                pi.on("resources_discover", () => ({ skillPaths: [...skillPaths] }));
              }
              return factory(pi);
            },
          } satisfies InlineExtension,
        ]
      : [],
  );
}

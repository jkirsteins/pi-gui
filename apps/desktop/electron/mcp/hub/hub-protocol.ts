import type { McpCopyInfo, McpServerDefinition } from "./mcp-hub";

/** Messages from main to the hub process. `id` is echoed in the `done` that answers it. */
export type HubInbound =
  | {
      readonly type: "start";
      readonly token: string;
      /** 0 on the first start; a restart asks for the port the hub had before. */
      readonly port: number;
      readonly appExecPath: string;
      readonly savedAnswersPath: string;
    }
  | { readonly type: "define"; readonly definition: McpServerDefinition }
  | { readonly type: "stop"; readonly id: number; readonly name: string }
  | { readonly type: "expireIdle"; readonly id: number };

/** Messages from the hub process to main. */
export type HubOutbound =
  | { readonly type: "ready"; readonly port: number }
  /** The port main asked for is taken by another program; the hub exits instead of moving. */
  | { readonly type: "port-taken" }
  | { readonly type: "copies"; readonly copies: readonly McpCopyInfo[] }
  | { readonly type: "done"; readonly id: number };

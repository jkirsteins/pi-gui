import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

export interface McpToolCall {
  readonly name: string;
  readonly arguments: unknown;
}

export interface OAuthMcpServer {
  /** The streamable-HTTP endpoint to put in `mcp.json`. */
  readonly url: string;
  /** What `/authorize` does with the next sign-in: redirect with a code, or with `access_denied`. */
  setAuthorizeMode(mode: "approve" | "deny"): void;
  /** Every `tools/call` that reached the server with a valid token. */
  readonly toolCalls: readonly McpToolCall[];
  /** How many requests reached the MCP endpoint: every connection pi makes to read or use it. */
  readonly mcpRequests: () => number;
  /** Number of PKCE-checked code exchanges that issued a token. */
  readonly tokensIssued: () => number;
  /** Number of `refresh_token` grants that reached the token endpoint, accepted or not. */
  readonly refreshRequests: () => number;
  /** The `scope` of every authorization request, in order. */
  readonly authorizeScopes: () => readonly string[];
  /** Makes every access token issued so far invalid, as when it expires; the MCP endpoint then answers 401. */
  readonly expireAccessTokens: () => void;
  readonly close: () => Promise<void>;
}

export interface OAuthMcpServerOptions {
  /** Listen here instead of on a free port, e.g. one `reserveFreePort` gave out earlier. */
  readonly port?: number;
  /** False makes a server that accepts every connection, with no sign-in. Default true. */
  readonly requireSignIn?: boolean;
  /** The one tool the server offers. Default `echo`. */
  readonly toolName?: string;
  /**
   * Issue a refresh token only when the authorization request asked for this scope (as Vercel does
   * for `offline_access`), and accept only refresh tokens this server issued. By default every
   * token response carries a refresh token and any refresh grant gets a new token.
   */
  readonly refreshTokenScope?: string;
}

/** A port nothing listens on now, for a server that "comes up" later at a URL written beforehand. */
export async function reserveFreePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", resolve));
  const { port } = probe.address() as AddressInfo;
  await new Promise<void>((resolve) => probe.close(() => resolve()));
  return port;
}

/**
 * A local MCP server over streamable HTTP that wants an OAuth sign-in before it answers: a 401
 * challenge pointing at its protected-resource metadata (RFC 9728), authorization-server metadata
 * (RFC 8414) with dynamic client registration and no client-ID-metadata-document support, an
 * authorize endpoint that redirects to the loopback callback, and a PKCE-checking token endpoint.
 */
export async function startOAuthMcpServer(
  options: OAuthMcpServerOptions = {},
): Promise<OAuthMcpServer> {
  const requireSignIn = options.requireSignIn ?? true;
  const toolName = options.toolName ?? "echo";
  const challenges = new Map<string, string>();
  /** The scope each authorization code was requested with. */
  const codeScopes = new Map<string, string>();
  const refreshTokens = new Set<string>();
  const authorizeScopes: string[] = [];
  let refreshRequests = 0;
  const accessTokens = new Set<string>();
  const toolCalls: McpToolCall[] = [];
  let authorizeMode: "approve" | "deny" = "approve";
  let tokensIssued = 0;
  let mcpRequests = 0;

  const server = createServer((request, response) => {
    handle(request, response).catch((error: unknown) => {
      response.writeHead(500, { "content-type": "text/plain" });
      response.end(String(error));
    });
  });

  async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const url = new URL(request.url ?? "/", base);
    const json = (status: number, body: unknown, headers: Record<string, string> = {}) => {
      response.writeHead(status, { "content-type": "application/json", ...headers });
      response.end(JSON.stringify(body));
    };

    if (url.pathname.startsWith("/.well-known/oauth-protected-resource")) {
      return json(200, { resource: `${base}/mcp`, authorization_servers: [base] });
    }
    if (
      url.pathname === "/.well-known/oauth-authorization-server" ||
      url.pathname === "/.well-known/openid-configuration"
    ) {
      return json(200, {
        issuer: base,
        authorization_endpoint: `${base}/authorize`,
        token_endpoint: `${base}/token`,
        registration_endpoint: `${base}/register`,
        response_types_supported: ["code"],
        grant_types_supported: ["authorization_code", "refresh_token"],
        code_challenge_methods_supported: ["S256"],
        token_endpoint_auth_methods_supported: ["none"],
        authorization_response_iss_parameter_supported: true,
      });
    }
    if (url.pathname === "/register") {
      const registration = JSON.parse(await readBody(request)) as Record<string, unknown>;
      return json(201, {
        ...registration,
        client_id: "pi-gui-test-client",
        client_id_issued_at: Math.floor(Date.now() / 1000),
        token_endpoint_auth_method: "none",
      });
    }
    if (url.pathname === "/authorize") {
      authorizeScopes.push(url.searchParams.get("scope") ?? "");
      const redirect = new URL(url.searchParams.get("redirect_uri") ?? "");
      redirect.searchParams.set("state", url.searchParams.get("state") ?? "");
      redirect.searchParams.set("iss", base);
      if (authorizeMode === "deny") {
        redirect.searchParams.set("error", "access_denied");
        redirect.searchParams.set("error_description", "The user denied access");
      } else {
        const code = `code-${randomBytes(6).toString("hex")}`;
        challenges.set(code, url.searchParams.get("code_challenge") ?? "");
        codeScopes.set(code, url.searchParams.get("scope") ?? "");
        redirect.searchParams.set("code", code);
      }
      response.writeHead(302, { location: redirect.href });
      return response.end();
    }
    if (url.pathname === "/token") {
      const form = new URLSearchParams(await readBody(request));
      let grantedScope: string | undefined;
      if (form.get("grant_type") === "refresh_token") {
        refreshRequests += 1;
        if (
          options.refreshTokenScope !== undefined &&
          !refreshTokens.has(form.get("refresh_token") ?? "")
        ) {
          return json(400, { error: "invalid_grant" });
        }
        grantedScope = options.refreshTokenScope;
      }
      if (form.get("grant_type") === "authorization_code") {
        const expected = challenges.get(form.get("code") ?? "");
        const actual = createHash("sha256")
          .update(form.get("code_verifier") ?? "")
          .digest("base64url");
        if (expected === undefined || expected !== actual) {
          return json(400, { error: "invalid_grant" });
        }
        grantedScope = codeScopes.get(form.get("code") ?? "");
        challenges.delete(form.get("code") ?? "");
        tokensIssued += 1;
      }
      const accessToken = `access-${randomBytes(8).toString("hex")}`;
      accessTokens.add(accessToken);
      const issuesRefreshToken =
        options.refreshTokenScope === undefined ||
        (grantedScope ?? "").split(" ").includes(options.refreshTokenScope);
      const refreshToken = issuesRefreshToken
        ? `refresh-${randomBytes(8).toString("hex")}`
        : undefined;
      if (refreshToken) refreshTokens.add(refreshToken);
      return json(200, {
        access_token: accessToken,
        token_type: "Bearer",
        expires_in: 3600,
        ...(refreshToken ? { refresh_token: refreshToken } : {}),
        ...(options.refreshTokenScope !== undefined && grantedScope !== undefined
          ? { scope: grantedScope }
          : {}),
      });
    }
    if (url.pathname === "/mcp") {
      mcpRequests += 1;
      const token = /^Bearer (.+)$/.exec(request.headers.authorization ?? "")?.[1];
      if (requireSignIn && (token === undefined || !accessTokens.has(token))) {
        return json(
          401,
          { error: "unauthorized" },
          {
            "www-authenticate": `Bearer resource_metadata="${base}/.well-known/oauth-protected-resource/mcp"`,
          },
        );
      }
      if (request.method !== "POST") {
        response.writeHead(405);
        return response.end();
      }
      const message = JSON.parse(await readBody(request)) as {
        id?: number | string;
        method: string;
        params?: { protocolVersion?: string; name?: string; arguments?: unknown };
      };
      if (message.id === undefined) {
        response.writeHead(202);
        return response.end();
      }
      const reply = (result: unknown) => json(200, { jsonrpc: "2.0", id: message.id, result });
      switch (message.method) {
        case "initialize":
          return reply({
            protocolVersion: message.params?.protocolVersion,
            capabilities: { tools: {} },
            serverInfo: { name: "pi-gui-oauth-test-server", version: "1.0.0" },
          });
        case "tools/list":
          return reply({
            tools: [
              {
                name: toolName,
                description: "Echoes the text it is given",
                inputSchema: { type: "object", properties: { text: { type: "string" } } },
              },
            ],
          });
        case "tools/call":
          toolCalls.push({
            name: message.params?.name ?? "",
            arguments: message.params?.arguments,
          });
          return reply({ content: [{ type: "text", text: "echo-result-from-server" }] });
        default:
          return json(200, {
            jsonrpc: "2.0",
            id: message.id,
            error: { code: -32601, message: "Method not found" },
          });
      }
    }
    response.writeHead(404);
    response.end();
  }

  await new Promise<void>((resolve) => server.listen(options.port ?? 0, "127.0.0.1", resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`,
    setAuthorizeMode: (mode) => {
      authorizeMode = mode;
    },
    toolCalls,
    mcpRequests: () => mcpRequests,
    tokensIssued: () => tokensIssued,
    refreshRequests: () => refreshRequests,
    authorizeScopes: () => [...authorizeScopes],
    expireAccessTokens: () => accessTokens.clear(),
    close: async () => {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

function readBody(request: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let body = "";
    request.on("data", (chunk: Buffer) => {
      body += chunk.toString();
    });
    request.on("end", () => resolve(body));
    request.on("error", reject);
  });
}

import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { JSON_RPC_ERROR, type CatalogMcpServer } from './server.js';

/**
 * The optional Streamable-HTTP-shaped transport: `node:http` only, one
 * JSON-RPC request per `POST /` and one JSON response, nothing streamed. This
 * is deliberately a small slice of the real Streamable HTTP transport (no
 * SSE, no session header, no GET-as-event-stream) — enough for a host that
 * cannot spawn a stdio child process (a tailnet host, a browser-side dev tool)
 * to reach the same read-only server, not a second protocol to maintain.
 *
 * Binds to `127.0.0.1` unless a caller explicitly names another host, so
 * starting this never quietly exposes the process to a network interface
 * nobody asked for.
 */

const MAX_BODY_BYTES = 1_000_000;

function readBody(request: IncomingMessage): Promise<string> {
  return new Promise((resolvePromise, rejectPromise) => {
    let bytes = 0;
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => {
      bytes += chunk.length;
      if (bytes > MAX_BODY_BYTES) {
        rejectPromise(new Error(`Request body exceeds ${MAX_BODY_BYTES} bytes.`));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on('end', () => resolvePromise(Buffer.concat(chunks).toString('utf8')));
    request.on('error', rejectPromise);
  });
}

const LOOPBACK_HOSTS: ReadonlySet<string> = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * A browser names the page behind every POST in `Origin`, and will send a
 * simple cross-origin POST without asking first. Some tools here write files,
 * so a page on any other site must not be able to call them, through DNS
 * rebinding or directly. MCP clients send no `Origin` at all.
 */
function isTrustedOrigin(origin: string | undefined): boolean {
  if (origin === undefined) return true;
  try {
    return LOOPBACK_HOSTS.has(new URL(origin).hostname);
  } catch {
    // "null", which is what a sandboxed frame or a local file sends.
    return false;
  }
}

function sendJson(response: ServerResponse, status: number, body: unknown): void {
  const text = JSON.stringify(body);
  response.writeHead(status, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(text) });
  response.end(text);
}

async function handleRequest(server: CatalogMcpServer, request: IncomingMessage, response: ServerResponse): Promise<void> {
  if (!isTrustedOrigin(request.headers.origin)) {
    sendJson(response, 403, {
      jsonrpc: '2.0',
      id: null,
      error: { code: JSON_RPC_ERROR.invalidRequest, message: 'Requests from other websites are refused.' },
    });
    return;
  }
  if (request.method === 'GET') {
    sendJson(response, 405, {
      jsonrpc: '2.0',
      id: null,
      error: { code: JSON_RPC_ERROR.invalidRequest, message: 'GET is not supported; POST one JSON-RPC request per call.' },
    });
    return;
  }
  if (request.method !== 'POST' || request.url !== '/') {
    sendJson(response, 404, {
      jsonrpc: '2.0',
      id: null,
      error: { code: JSON_RPC_ERROR.invalidRequest, message: 'POST exactly "/" with one JSON-RPC request body.' },
    });
    return;
  }

  let body: string;
  try {
    body = await readBody(request);
  } catch (error) {
    sendJson(response, 413, {
      jsonrpc: '2.0',
      id: null,
      error: { code: JSON_RPC_ERROR.invalidRequest, message: error instanceof Error ? error.message : String(error) },
    });
    return;
  }

  const result = await Promise.resolve(server.handleLine(body));
  if (result === null) {
    // A notification: JSON-RPC forbids answering one at all. `204 No
    // Content` is the one HTTP status that says exactly that.
    response.writeHead(204);
    response.end();
    return;
  }
  sendJson(response, 200, result);
}

export interface HttpServerHandle {
  /**
   * The underlying `node:http` server, typed `unknown` in this PUBLIC
   * interface deliberately: this package's declared consumers (down to
   * `moduleResolution: "node10"`, proven without `@types/node` installed by
   * `verify:packages`) must type-check without that package, and `port`,
   * `host` and `close` are everything a caller of this function needs. Cast
   * it back to `Server` internally if a host genuinely needs the instance.
   */
  readonly server: unknown;
  readonly port: number;
  readonly host: string;
  readonly close: () => Promise<void>;
}

/**
 * Starts the transport. `port: 0` asks the OS for an ephemeral free port —
 * the actual bound port is read back off the server and returned, which is
 * what lets a test start one without racing a fixed port number.
 */
export function startHttpServer(
  server: CatalogMcpServer,
  options: { readonly port: number; readonly host?: string } = { port: 0 },
): Promise<HttpServerHandle> {
  const host = options.host ?? '127.0.0.1';
  const httpServer = createServer((request, response) => {
    handleRequest(server, request, response).catch((error: unknown) => {
      if (!response.headersSent) {
        sendJson(response, 500, {
          jsonrpc: '2.0',
          id: null,
          error: { code: JSON_RPC_ERROR.internal, message: error instanceof Error ? error.message : String(error) },
        });
      } else {
        response.end();
      }
    });
  });
  return new Promise((resolvePromise, rejectPromise) => {
    httpServer.once('error', rejectPromise);
    httpServer.listen(options.port, host, () => {
      const address = httpServer.address();
      const port = typeof address === 'object' && address !== null ? address.port : options.port;
      resolvePromise({
        server: httpServer,
        port,
        host,
        close: () => new Promise((resolveClose) => httpServer.close(() => resolveClose())),
      });
    });
  });
}

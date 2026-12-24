#!/usr/bin/env node
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { serveStdio, startHttpServer } from '@ahling_dev/agent-ui-core/mcp-server';
import { createStudioMcpServer } from './index.js';

/**
 * The `agent-ui-studio` bin. Speaks JSON-RPC on stdio by default, or over HTTP
 * with `--http <port>`. Nothing but protocol messages is written to stdout.
 */
const USAGE = 'Usage: agent-ui-studio [--recipes <directory>] [--http <port> [--host <host>]]';

function readOptions() {
  const { values } = parseArgs({
    options: { recipes: { type: 'string' }, http: { type: 'string' }, host: { type: 'string' }, help: { type: 'boolean' } },
  });
  const port = values.http === undefined ? undefined : Number(values.http);
  if (port !== undefined && (!Number.isInteger(port) || port < 0 || port > 65_535)) {
    throw new Error(`--http requires a port number (0-65535), got ${JSON.stringify(values.http)}.`);
  }
  return { recipesDirectory: resolve(values.recipes ?? 'agent-ui-recipes'), port, host: values.host, help: values.help === true };
}

async function main(): Promise<void> {
  const { recipesDirectory, port, host, help } = readOptions();
  if (help) {
    process.stderr.write(`${USAGE}\n`);
    return;
  }
  const server = await createStudioMcpServer({ recipesDirectory });
  if (port === undefined) {
    serveStdio(server, process.stdin, process.stdout);
    return;
  }
  const handle = await startHttpServer(server, host === undefined ? { port } : { port, host });
  process.stderr.write(`agent-ui-studio listening on http://${handle.host}:${handle.port}\n`);
}

try {
  await main();
} catch (error) {
  process.stderr.write(`agent-ui-studio could not start: ${error instanceof Error ? error.message : String(error)}\n${USAGE}\n`);
  process.exitCode = 1;
}

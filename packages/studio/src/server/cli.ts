#!/usr/bin/env node
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { serveStdio, startHttpServer } from '@ahling_dev/agent-ui-core/mcp-server';
import { createStudioMcpServer } from './index.js';

/**
 * The `agent-ui-studio` bin. Speaks JSON-RPC on stdio by default, or over HTTP
 * with `--http <port>`. Nothing but protocol messages is written to stdout.
 */
const USAGE = 'Usage: agent-ui-studio [--project <directory>] [--recipes <directory>] [--http <port> [--host <host>]]';

function readOptions() {
  const { values } = parseArgs({
    options: { project: { type: 'string' }, recipes: { type: 'string' }, http: { type: 'string' }, host: { type: 'string' }, help: { type: 'boolean' } },
  });
  const port = values.http === undefined ? undefined : Number(values.http);
  if (port !== undefined && (!Number.isInteger(port) || port < 0 || port > 65_535)) {
    throw new Error(`--http requires a port number (0-65535), got ${JSON.stringify(values.http)}.`);
  }
  const projectDirectory = resolve(values.project ?? '.');
  return { projectDirectory, recipesDirectory: resolve(projectDirectory, values.recipes ?? 'agent-ui-recipes'), port, host: values.host, help: values.help === true };
}

/** The app may run a second copy of this server for the builder on screen, so both need to find the same open drafts. */
function sharedDrafts(): string | undefined {
  const state = process.env['XDG_STATE_HOME'] || process.env['LOCALAPPDATA'] || join(homedir(), '.local', 'state');
  const directory = join(state, 'agent-ui-studio', 'drafts');
  try {
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    return directory;
  } catch (error) {
    process.stderr.write(`agent-ui-studio keeps open drafts in memory, because it could not use ${directory}: ${error instanceof Error ? error.message : String(error)}\n`);
    return undefined;
  }
}

async function main(): Promise<void> {
  const { projectDirectory, recipesDirectory, port, host, help } = readOptions();
  if (help) {
    process.stderr.write(`${USAGE}\n`);
    return;
  }
  // Over HTTP every client already reaches this one process.
  const draftsDirectory = port === undefined ? sharedDrafts() : undefined;
  const server = await createStudioMcpServer({
    projectDirectory, recipesDirectory,
    ...(draftsDirectory === undefined ? {} : { draftsDirectory }),
    // Anyone who can reach the port could share under this person's name, so over HTTP they finish on github.com.
    githubSignIn: port === undefined,
  });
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

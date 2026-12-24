import { readFile } from 'node:fs/promises';
import type { Plugin } from 'esbuild';

const JSON_SCHEMA_WRITER = /[\\/]zod[\\/]v4[\\/]core[\\/]to-json-schema\.js$/;
const EXPORTED = /^export (?:const|function) (\w+)|^export \{ \w+ as (\w+) \};/gm;
const SCHEMAS = /[\\/]zod[\\/]v4[\\/]core[\\/]schemas\.js$/;
const IPV6_CHECK = 'return canParseURL(`http://[${value}]`);';

/** Zod calls these while it builds a schema, to make the method that writes JSON Schema. */
const MAKES_METHOD = /^create\w+Method$/;
const refusal = (feature: string) => `throw new Error('This document was built without ${feature}.');`;

/** Zod names the JSON Schema dialects by their https address. */
async function withoutJsonSchema(path: string): Promise<string> {
  const names = [...(await readFile(path, 'utf8')).matchAll(EXPORTED)].flatMap(([, declared, renamed]) => declared ?? renamed ?? []);
  if (!names.some((name) => MAKES_METHOD.test(name))) throw new Error(`${path} no longer holds Zod's JSON Schema writer.`);
  return [
    `const unavailable = () => { ${refusal('JSON Schema support')} };`,
    'const makeMethod = () => unavailable;',
    `export { ${names.map((name) => `${MAKES_METHOD.test(name) ? 'makeMethod' : 'unavailable'} as ${name}`).join(', ')} };`,
  ].join('\n');
}

/** Zod checks an IPv6 address by reading it as the host of an http address. */
async function withoutIPv6(path: string): Promise<string> {
  const source = await readFile(path, 'utf8');
  if (!source.includes(IPV6_CHECK)) throw new Error(`${path} no longer checks an IPv6 address the way this build leaves out.`);
  return source.replace(IPV6_CHECK, refusal('IPv6 address checks'));
}

/**
 * Leaves the two parts of Zod that hold an outside address out of a browser
 * document.
 *
 * Zod's schemas refer to both, so a bundler cannot drop them by itself. No
 * widget document uses either. Without them the rule that a document names no
 * outside address stays exact. Using one throws, so a document that starts to
 * need it fails where it asks.
 */
export const withoutZodAddresses: Plugin = {
  name: 'without-zod-addresses',
  setup(context) {
    context.onLoad({ filter: JSON_SCHEMA_WRITER }, async ({ path }) => ({ contents: await withoutJsonSchema(path), loader: 'js' }));
    context.onLoad({ filter: SCHEMAS }, async ({ path }) => ({ contents: await withoutIPv6(path), loader: 'js' }));
  },
};

import { Effect, FileSystem, Schema } from 'effect';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { basename, dirname, resolve } from 'node:path';
import { PACKAGES, PACKAGE_VERSION, tarballName } from './package-config.mts';

export const PACK_PIN_FILE = 'vendor-pin.json';
export const PACK_PIN_SCHEMA = 'agent-ui/vendor-pin@1';
const PACK_REPOSITORY = 'https://github.com/ahling-works/agent-ui';

const tarballFields = { name: Schema.String, version: Schema.String, filename: Schema.String };
const digestFields = { bytes: Schema.Number, sha256: Schema.String, integrity: Schema.String };
const PackPinSchema = Schema.Struct({
  schema: Schema.Literal(PACK_PIN_SCHEMA),
  source: Schema.Struct({ repository: Schema.String, commit: Schema.String, dirty: Schema.Boolean }),
  packages: Schema.Array(Schema.Struct({ ...tarballFields, ...digestFields })),
});
const PackRowSchema = Schema.Struct({
  ...tarballFields,
  integrity: Schema.String,
  size: Schema.Number,
  unpackedSize: Schema.Number,
  entryCount: Schema.Number,
  files: Schema.Array(Schema.Struct({ path: Schema.String })),
});

type PackedTarball = typeof PackRowSchema.Type;
export type SourceState = { readonly commit: string; readonly dirty: boolean };
type PackPin = typeof PackPinSchema.Type;
type PackPinEntry = PackPin['packages'][number];
type TarballIdentity = Pick<PackPinEntry, 'name' | 'version' | 'filename'>;

const generatedPaths = new Set([
  'node_modules/', 'artifacts/', '_site/', 'docs-site/dist/', 'docs-site/dist-program/',
  'tools/dojo/dist/', 'test-results/', 'playwright-report/',
  ...[...PACKAGES.map(({ directory }) => directory), 'tools'].flatMap(directory => [
    `${directory}/dist/`, `${directory}/node_modules/`, `${directory}/tsconfig.tsbuildinfo`,
  ]),
]);

/** Include ignored source inputs. Exempt only known generated and installed paths. */
export function readSourceState(cwd: string): SourceState {
  const git = (...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' });
  const status = git('status', '--porcelain=v1', '--untracked-files=normal', '--ignored=matching', '-z');
  const dirty = status.split('\0').some(entry => entry !== '' && !isGeneratedEntry(entry));
  return { commit: git('rev-parse', 'HEAD').trim(), dirty };
}

function isGeneratedEntry(entry: string): boolean {
  return entry.startsWith('!! ') && generatedPaths.has(entry.slice(3));
}

function tarballSha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function digestTarball(packed: TarballIdentity, bytes: Uint8Array): PackPinEntry {
  return {
    name: packed.name,
    version: packed.version,
    filename: packed.filename,
    bytes: bytes.length,
    sha256: tarballSha256(bytes),
    integrity: `sha512-${createHash('sha512').update(bytes).digest('base64')}`,
  };
}

export function readNpmPackRow(raw: unknown, name: string) {
  if (!Array.isArray(raw) || raw.length !== 1) {
    throw new Error(`npm pack returned the wrong package for ${name}`);
  }
  const manifestEntry: unknown = raw[0];
  const packed = Schema.decodeUnknownSync(PackRowSchema)(manifestEntry);
  if (packed.name !== name) throw new Error(`npm pack returned the wrong package for ${name}`);
  assertTarballIdentity(packed);
  return { packed, manifestEntry };
}

function assertTarballIdentity(entry: TarballIdentity): void {
  if (entry.version !== PACKAGE_VERSION || entry.filename !== tarballName(entry.name)) {
    throw new Error(`Unexpected tarball identity for ${entry.name}@${entry.version}.`);
  }
}

function orderedPackages<T extends TarballIdentity>(entries: readonly T[], catalog = PACKAGES): readonly T[] {
  const byName = new Map(entries.map(entry => [entry.name, entry]));
  if (entries.length !== catalog.length || byName.size !== entries.length) {
    throw new Error('Expected exactly one tarball for each coordinated package.');
  }
  return catalog.map(({ name }) => {
    const entry = byName.get(name);
    if (!entry) throw new Error(`Missing coordinated package ${name}.`);
    assertTarballIdentity(entry);
    return entry;
  });
}

const resolveArtifactFile = Effect.fnUntraced(function* (
  fs: FileSystem.FileSystem, directory: string, filename: string, description: string,
) {
  const root = yield* fs.realPath(directory);
  const path = resolve(root, filename);
  if (basename(filename) !== filename || dirname(path) !== root || (yield* fs.realPath(path)) !== path) {
    return yield* Effect.fail(new Error(`${description} escapes the artifacts directory (${filename}).`));
  }
  return path;
});

const readTarball = Effect.fnUntraced(function* (fs: FileSystem.FileSystem, artifactDir: string, identity: TarballIdentity) {
  const path = yield* resolveArtifactFile(fs, artifactDir, identity.filename, 'Tarball');
  const bytes = yield* fs.readFile(path);
  return { path, entry: digestTarball(identity, bytes) };
});

export const verifyRepackedTarball = Effect.fnUntraced(function* (
  repackDir: string, repacked: PackedTarball, expected: PackPinEntry,
) {
  const fs = yield* FileSystem.FileSystem;
  const { entry } = yield* readTarball(fs, repackDir, repacked);
  if (entry.sha256 !== expected.sha256) {
    return yield* Effect.fail(new Error(`${repacked.name} tarball is not byte-deterministic across two packs`));
  }
});

function matchesBytes(expected: PackPinEntry, actual: PackPinEntry): boolean {
  return expected.bytes === actual.bytes && expected.sha256 === actual.sha256 && expected.integrity === actual.integrity;
}

export const writtenPackPin = Effect.fnUntraced(function* (
  artifactDir: string, packed: readonly Pick<PackedTarball, keyof TarballIdentity | 'size' | 'integrity'>[],
  source: SourceState,
) {
  const fs = yield* FileSystem.FileSystem;
  const entries = yield* Effect.try(() => orderedPackages(packed));
  const packages = yield* Effect.forEach(entries, entry => Effect.gen(function* () {
    const { entry: actual } = yield* readTarball(fs, artifactDir, entry);
    if (actual.integrity !== entry.integrity || actual.bytes !== entry.size) {
      return yield* Effect.fail(new Error(`npm pack metadata differs from tarball bytes for ${entry.name}.`));
    }
    return actual;
  }));
  return { schema: PACK_PIN_SCHEMA, source: { repository: PACK_REPOSITORY, ...source }, packages } satisfies PackPin;
});

export const verifyPackPin = Effect.fnUntraced(function* (
  artifactDir: string, expected: {
    readonly commit: string;
    readonly requireClean?: boolean;
    readonly release?: { readonly catalog: typeof PACKAGES; readonly manifestSha256: string };
  },
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* resolveArtifactFile(fs, artifactDir, PACK_PIN_FILE, 'Vendor pin');
  const contents = yield* fs.readFileString(path);
  if (expected.release && createHash('sha256').update(contents).digest('hex') !== expected.release.manifestSha256) {
    return yield* Effect.fail(new Error('Vendor pin differs from the approved release manifest.'));
  }
  const pin = yield* Effect.try(() => Schema.decodeUnknownSync(PackPinSchema)(JSON.parse(contents)));
  if (pin.source.repository !== PACK_REPOSITORY || pin.source.commit !== expected.commit) {
    return yield* Effect.fail(new Error('Vendor pin describes another source revision.'));
  }
  if (expected.requireClean && pin.source.dirty) {
    return yield* Effect.fail(new Error('Vendor pin was recorded from a dirty checkout.'));
  }

  const entries = yield* Effect.try(() => orderedPackages(pin.packages, expected.release?.catalog));
  return yield* Effect.forEach(entries, entry => Effect.gen(function* () {
    const { path, entry: actual } = yield* readTarball(fs, artifactDir, entry);
    if (!matchesBytes(entry, actual)) {
      return yield* Effect.fail(new Error(`Vendor pin differs from tarball bytes for ${entry.name}.`));
    }
    return { path, ...actual };
  }));
});

export const verifyPackManifest = Effect.fnUntraced(function* (artifactDir: string, entries: readonly PackPinEntry[]) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* resolveArtifactFile(fs, artifactDir, 'pack-manifest.json', 'Pack manifest');
  const contents = yield* fs.readFileString(path);
  return yield* Effect.try(() => matchPackManifest(JSON.parse(contents), entries));
});

function matchPackManifest(raw: unknown, entries: readonly PackPinEntry[]): readonly PackedTarball[] {
  const rows = orderedPackages(Schema.decodeUnknownSync(Schema.Array(PackRowSchema))(raw));
  const pins = new Map(entries.map(entry => [entry.name, entry]));
  for (const row of rows) {
    const pin = pins.get(row.name);
    if (row.integrity !== pin?.integrity || row.size !== pin.bytes) {
      throw new Error(`Pack manifest differs from the vendor pin for ${row.name}.`);
    }
  }
  return rows;
}

import { describe, expect, it } from 'vitest';
import {
  DEFAULT_A2UI_PROTOCOL_VERSION,
  parseA2UIMessage,
  SUPPORTED_A2UI_PROTOCOL_VERSIONS,
} from './protocol.js';

const createKey = ['create', 'Surface'].join('');
const nodesKey = ['update', 'Components'].join('');
const dataKey = ['update', 'DataModel'].join('');
const deleteKey = ['delete', 'Surface'].join('');
const callKey = ['call', 'Function'].join('');
const responseKey = ['action', 'Response'].join('');
const catalogKey = ['catalog', 'Id'].join('');

describe('the versioned declarative protocol boundary', () => {
  it('defaults to the production protocol line and advertises the candidate separately', () => {
    expect(DEFAULT_A2UI_PROTOCOL_VERSION).toBe('v0.9');
    expect(SUPPORTED_A2UI_PROTOCOL_VERSIONS).toEqual(['v0.9', 'v0.9.1', 'v1.0', '1.0']);
  });

  it('accepts the official production patch alias and its function return type', () => {
    expect(
      parseA2UIMessage({
        version: 'v0.9.1',
        [nodesKey]: {
          surfaceId: 'profile',
          components: [
            {
              id: 'root',
              component: 'Text',
              text: { call: 'formatName', args: { value: 'Ada' }, returnType: 'string' },
            },
          ],
        },
      }),
    ).toMatchObject({
      success: true,
      operation: {
        version: 'v0.9.1',
        nodes: [
          {
            props: {
              text: { call: 'formatName', args: { value: 'Ada' }, returnType: 'string' },
            },
          },
        ],
      },
    });
    expect(
      parseA2UIMessage({
        version: 'v0.9.1',
        [dataKey]: { surfaceId: 'profile', path: '/person' },
      }),
    ).toMatchObject({ success: true, operation: { delete: true } });
  });

  it('normalizes production lifecycle messages into SDK-independent operations', () => {
    const created = parseA2UIMessage({
      version: 'v0.9',
      [createKey]: { surfaceId: 'profile', [catalogKey]: 'aui://agent-ui/v1' },
    });
    expect(created).toEqual({
      success: true,
      operation: {
        kind: 'create',
        version: 'v0.9',
        surfaceId: 'profile',
        catalog: 'aui://agent-ui/v1',
        sendData: false,
        nodes: [],
        data: {},
      },
    });

    const nodes = parseA2UIMessage({
      version: 'v0.9',
      [nodesKey]: {
        surfaceId: 'profile',
        components: [
          {
            id: 'root',
            component: 'Panel',
            children: ['title'],
            label: 'Profile',
          },
        ],
      },
    });
    expect(nodes.success && nodes.operation).toMatchObject({
      kind: 'nodes',
      nodes: [
        {
          id: 'root',
          type: 'Panel',
          children: ['title'],
          props: { label: 'Profile' },
        },
      ],
    });
  });

  it('keeps the candidate version opt-in and supports its atomic creation payload', () => {
    const input = {
      version: 'v1.0',
      [createKey]: {
        surfaceId: 'profile',
        components: [{ id: 'root', component: 'Text', text: 'Hello' }],
        dataModel: { person: 'Ada' },
      },
    };
    expect(parseA2UIMessage(input)).toMatchObject({
      success: false,
      problems: [{ path: '/version' }],
    });
    expect(parseA2UIMessage(input, ['v0.9', 'v1.0'])).toMatchObject({
      success: true,
      operation: {
        kind: 'create',
        nodes: [{ id: 'root', type: 'Text', props: { text: 'Hello' } }],
        data: { person: 'Ada' },
      },
    });
  });

  it('preserves the different deletion semantics across protocol versions', () => {
    expect(
      parseA2UIMessage({
        version: 'v0.9',
        [dataKey]: { surfaceId: 'profile', path: '/person' },
      }),
    ).toMatchObject({ success: true, operation: { kind: 'data', delete: true } });

    expect(
      parseA2UIMessage(
        {
          version: 'v1.0',
          [dataKey]: { surfaceId: 'profile', path: '/person', value: null },
        },
        ['v1.0'],
      ),
    ).toMatchObject({ success: true, operation: { kind: 'data', delete: true } });
  });

  it('rejects malformed envelopes and unsupported extra fields without throwing', () => {
    const result = parseA2UIMessage({
      version: 'v0.9',
      [deleteKey]: { surfaceId: 'profile', unexpected: true },
    });
    expect(result.success).toBe(false);
    expect(!result.success && result.problems.length).toBeGreaterThan(0);
  });

  it('requires a candidate data update value and rejects non-JSON component values', () => {
    expect(
      parseA2UIMessage(
        { version: 'v1.0', [dataKey]: { surfaceId: 'profile' } },
        ['v1.0'],
      ).success,
    ).toBe(false);
    expect(
      parseA2UIMessage({
        version: 'v0.9',
        [nodesKey]: {
          surfaceId: 'profile',
          components: [{ id: 'root', component: 'Text', text: () => 'unsafe' }],
        },
      }).success,
    ).toBe(false);
  });

  it('models candidate function calls and action responses exactly', () => {
    expect(
      parseA2UIMessage(
        {
          version: 'v1.0',
          functionCallId: 'lookup-1',
          wantResponse: true,
          [callKey]: { call: 'lookup', catalogId: 'aui://functions/v1', args: { id: 7 } },
        },
        ['v1.0'],
      ),
    ).toMatchObject({
      success: true,
      operation: {
        kind: 'call',
        functionCallId: 'lookup-1',
        wantResponse: true,
        call: { name: 'lookup', catalog: 'aui://functions/v1', args: { id: 7 } },
      },
    });
    expect(
      parseA2UIMessage(
        {
          version: 'v1.0',
          actionId: 'action-1',
          [responseKey]: { value: ['one', 'two'] },
        },
        ['v1.0'],
      ),
    ).toMatchObject({
      success: true,
      operation: { kind: 'action-response', actionId: 'action-1', value: ['one', 'two'] },
    });
  });

  it('rejects removed candidate surface metadata and accepts arbitrary bounded component IDs', () => {
    expect(
      parseA2UIMessage(
        {
          version: 'v1.0',
          [createKey]: { surfaceId: 'profile', metadata: { extensions: {} } },
        },
        ['v1.0'],
      ).success,
    ).toBe(false);
    expect(
      parseA2UIMessage(
        {
          version: 'v1.0',
          [createKey]: {
            surfaceId: 'profile',
            components: [{ id: 'row item-1', component: 'Text', text: 'Allowed' }],
          },
        },
        ['v1.0'],
      ).success,
    ).toBe(true);
    expect(
      parseA2UIMessage(
        {
          version: 'v1.0',
          [createKey]: {
            surfaceId: 'profile',
            components: [{ id: 'root', component: 'not-a-type', text: 'Rejected' }],
          },
        },
        ['v1.0'],
      ).success,
    ).toBe(false);
  });
});

describe('an oversized message', () => {
  const update = (components: readonly unknown[]) => parseA2UIMessage({ version: 'v0.9', [nodesKey]: { surfaceId: 'profile', components } });

  it('is refused for its size before its components are read', () => {
    expect(update(Array(300_000).fill({}))).toEqual({
      success: false,
      problems: [{ path: '/', message: 'message holds more than 100000 values' }],
    });
  });

  it('lists the first problems and stops, however many components are wrong', () => {
    const reserved = Array.from({ length: 30_000 }, (_, index) => ({ id: `surface-${index}`, component: 'Surface' }));
    const parsed = update(reserved);
    if (parsed.success) throw new Error('a reserved component passed');
    expect(parsed.problems[0]).toEqual({ path: `/${nodesKey}/components/0/component`, message: 'Surface is reserved' });
    expect(parsed.problems).toHaveLength(256);
  });

  it('is measured without running a getter', () => {
    const message = Object.defineProperty({ version: 'v0.9', deleteSurface: { surfaceId: 's' } }, 'extra', {
      enumerable: true,
      get: () => { throw new Error('ran the getter'); },
    });
    expect(parseA2UIMessage(message)).toEqual({ success: false, problems: [{ path: '/', message: "Unrecognized key(s) in object: 'extra'" }] });
  });

  it('answers 99,000 empty components instead of throwing', () => {
    expect(update(Array(99_000).fill({}))).toEqual({ success: false, problems: [{ path: '/', message: 'Invalid input' }] });
  });

  it('takes a large message of good components', () => {
    const parsed = update(Array.from({ length: 20_000 }, (_, index) => ({ id: `text-${index}`, component: 'Text' })));
    expect(parsed.success).toBe(true);
  });
});

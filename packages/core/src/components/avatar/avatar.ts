import { css, html, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { avatarPreviewReference, embeddedAvatarPreview } from './preview-image.js';
import styles from './avatar.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading who this is' },
  streaming: {
    title: 'Still working out who this is',
    detail: 'The name may change before it settles.',
  },
  empty: {
    title: 'Nobody is on this yet',
    detail: 'No person has been attached to it.',
    action: 'Assign someone',
  },
  error: {
    title: 'Could not show this person',
    detail: 'It arrived with no name, so only a coloured circle would be left.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact before this person was identified',
    detail: 'The name and picture may be out of date.',
    action: 'Reconnect',
  },
  ready: { title: 'Person' },
} as const satisfies SurfaceStateCopy;

const RELATIVE_IMAGE_BASE = new URL('https://aui.invalid/');

type ApprovedImageSource = {
  readonly url: string;
  readonly remote: boolean;
};

export type AvatarImageUrlRequest = {
  readonly url: string;
  approve(): void;
};

function approvedImageSource(raw: string): ApprovedImageSource | undefined {
  const url = raw.trim();
  if (url === '') return undefined;

  if (/^[a-z][a-z\d+.-]*:/iu.test(url)) {
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return undefined;
      return { url, remote: true };
    } catch {
      return undefined;
    }
  }

  try {
    const parsed = new URL(url, RELATIVE_IMAGE_BASE);
    if (parsed.origin !== RELATIVE_IMAGE_BASE.origin || parsed.username || parsed.password) {
      return undefined;
    }
    return { url, remote: false };
  } catch {
    return undefined;
  }
}

/**
 * The initials a name reduces to: first letter of the first word, plus the
 * first letter of the last word when there is more than one.
 *
 * Exported because it is the FALLBACK's whole content — if this returns
 * nothing for a name a real person has, the avatar draws an empty circle,
 * which is the defect this component exists to prevent. Iterating with
 * `[...word]` rather than `word[0]` is why: `charAt(0)` on a name starting
 * with an astral character (an emoji, or scripts outside the BMP) returns
 * half a surrogate pair, and half a surrogate pair renders as a replacement
 * box.
 */
export function initialsFrom(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';
  const first = [...words[0]!][0] ?? '';
  const last = words.length > 1 ? ([...words[words.length - 1]!][0] ?? '') : '';
  return `${first}${last}`.toLocaleUpperCase();
}

/**
 * The small round mark that stands for one person.
 *
 * ### The picture is the decoration; the initials are the component
 *
 * An avatar's picture is the part most likely to be missing, and it fails
 * silently: an expired SAS link, a person who never uploaded one, a Graph
 * photo endpoint returning 404 for a member with no thumbnail, or — inside an
 * MCP Apps widget — a remote URL that the document's own CSP (`img-src 'self'
 * data:`) blocks outright. In every one of those cases the browser renders
 * nothing, and an avatar built picture-first becomes an empty circle beside a
 * row, indistinguishable from a person who is not there.
 *
 * So the initials are ALWAYS in the DOM and the picture is layered over them.
 * There is no "load succeeded" branch to get wrong: nothing has to fire for
 * the fallback to be correct, and when the image does fail the `error` handler
 * only has to hide a layer that was already sitting on top of the answer.
 * A name that reduces to no initials at all — an empty name — is the error
 * state, for the same reason an unlabelled Badge is: a coloured circle with
 * nothing in it is colour used as the only signal.
 *
 * ### One accessible name, on the root
 *
 * The root carries `role="img"` and `aria-label` with the person's full name,
 * and everything inside it is decorative: the initials are an abbreviation
 * ("MA" is noise when "Markus Ahling" is available) and the picture is
 * `alt=""`. Naming the `<img>` as well would announce the person twice when
 * the picture loads and leave broken-image alt text sitting beside the
 * initials when it does not — the fallback would be visible and audible at the
 * same time, saying the same thing twice.
 *
 * ### Remote pictures require the host
 *
 * Relative pictures are same-origin and render directly. A credential-free
 * HTTPS picture renders only when the host synchronously approves the composed
 * `aui-avatar-image-url-requested` event. This keeps a model-authored URL
 * from becoming a tracking request before the host can apply its origin and
 * privacy policy. Executable, inline-data, downgrade, credential-bearing and
 * protocol-relative URLs never reach the native `src` sink.
 *
 * ### Why one component rather than eleven
 *
 * Measured 2026-08-18 in `wagonworks-installer`: 11 Razor files and 10
 * stylesheets each drawing their own round initials mark. What they actually
 * varied was scale and corner, so both are attribute recipes here
 * (`:host([size='...'])`, `:host([shape='...'])`) rather than separate files.
 *
 * Takes data and tokens only — no transport, no host handle, no protocol
 * vocabulary (P1).
 */
@customElement('aui-avatar')
export class Avatar extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** Who this mark stands for. It IS the accessible name, and the initials. */
  @property({ type: String }) accessor name = '';

  /** Where the person's picture lives, if there is one. */
  @property({ type: String, attribute: 'image-url' }) accessor imageUrl = '';

  /** How large the mark is, on the shared 24/32/48 ladder. */
  @property({ type: String, reflect: true }) accessor size: 'sm' | 'md' | 'lg' = 'md';

  /** Whether the mark is round or square-cornered. */
  @property({ type: String, reflect: true }) accessor shape: 'circle' | 'square' = 'circle';

  /** Whether the picture at `imageUrl` failed to load. Never set from outside. */
  @state() private accessor imageFailed = false;

  private approvedImageUrl = '';

  /**
   * An avatar with no name is a coloured circle and nothing else.
   *
   * It has no initials to fall back to, no accessible name, and nothing a
   * screen reader or a greyscale print can report — so it resolves to the
   * error state, which at least says what is missing.
   */
  protected override get stateKind(): SurfaceState {
    const kind = super.stateKind;
    return kind === 'ready' && initialsFrom(this.name) === '' ? 'error' : kind;
  }

  override willUpdate(changed: PropertyValues<this>): void {
    // A new URL has not failed yet. Without this, one 404 would permanently
    // suppress every later picture on the same element — and these elements
    // are recycled hard, one per row in a list that re-sorts.
    if (changed.has('imageUrl')) {
      this.imageFailed = false;
      const source = approvedImageSource(this.imageUrl);
      if (source === undefined) {
        this.approvedImageUrl = '';
      } else if (!source.remote) {
        this.approvedImageUrl = source.url === avatarPreviewReference
          ? embeddedAvatarPreview(this.ownerDocument) ?? source.url
          : source.url;
      } else {
        let approved = false;
        const detail: AvatarImageUrlRequest = Object.freeze({
          url: source.url,
          approve: () => {
            approved = true;
          },
        });
        this.dispatchEvent(
          new CustomEvent<AvatarImageUrlRequest>('aui-avatar-image-url-requested', {
            bubbles: true,
            composed: true,
            detail,
          }),
        );
        this.approvedImageUrl = approved ? source.url : '';
      }
    }
  }

  private failImage(): void {
    this.imageFailed = true;
  }

  /**
   * One circle, the size of the portrait that is coming: `reservesReadyBox`
   * lays it over the real mark, so the host's box is the mark's own at every
   * `size` and every `--aui-density`, with nothing for `avatar.css` to
   * state.
   */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-circle"></span>`;
  }

  /**
   * The two arrival states keep the mark's box: a row whose avatar grew the
   * moment it started loading would shove every name beside it sideways. The
   * real mark is the spacer under `loading` — hidden and inert, since it is
   * last render's picture and name, not this one's — and stays on screen
   * under `streaming`, since a name still settling is more honest than no
   * name at all.
   */
  protected override get reservesReadyBox(): boolean {
    return true;
  }

  /** Who someone is rarely changes; the last known name and picture, with a
   * stale warning beside them, beats a blank circle where a person just was.
   */
  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }

  protected override renderReady(): TemplateResult {
    const url = this.approvedImageUrl;

    // The picture is HIDDEN on failure rather than removed. Removing it would
    // make ::part(image) exist or not depending on whether a network request
    // succeeded, which is a styling contract a consumer cannot write against.
    return html`
      <span class="root" part="root" role="img" aria-label=${this.name}>
        <span class="initials" part="initials" aria-hidden="true">${initialsFrom(this.name)}</span>
        ${url === ''
          ? nothing
          : html`<img
              class="image"
              part="image"
              src=${url}
              referrerpolicy="no-referrer"
              alt=""
              aria-hidden="true"
              ?data-failed=${this.imageFailed}
              @error=${() => this.failImage()}
            />`}
      </span>
    `;
  }
}

export const AvatarEntry = defineComponent({
  name: 'Avatar',
  tagName: 'aui-avatar',
  description:
    'Stand for one person with a small round mark — in a row, beside a message, on an ' +
    'assignment. Always give it the person\'s full name: the name is the accessible name, ' +
    'and its initials are what shows when there is no picture or the picture fails to load. ' +
    'Pass imageUrl only when you have one; leaving it out is a supported, complete ' +
    'appearance, not a degraded one. Use size to fit the row and shape "square" where the ' +
    'surrounding design is square-cornered. It stands for a person; it is not a control and ' +
    'nothing in it can be pressed.',
  props: z.object({
    name: z
      .string()
      .describe(
        'Who this mark stands for, e.g. "Markus Ahling". It is read as the accessible name ' +
          'and reduced to the initials shown when there is no picture.',
      ),
    imageUrl: z
      .string()
      .optional()
      .describe(
        'A same-origin relative or credential-free HTTPS location for the person\'s picture. ' +
          'Remote HTTPS locations require synchronous host approval; omit it when there is ' +
          'none. Initials appear when the location is rejected or the picture fails to load.',
      ),
    size: z
      .enum(['sm', 'md', 'lg'])
      .optional()
      .describe('How large the mark is: "sm", "md" or "lg". Defaults to "md".'),
    shape: z
      .enum(['circle', 'square'])
      .optional()
      .describe('Whether the mark is round or square-cornered. Defaults to "circle".'),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the person is known.'),
  }),
  elementProperties: [
    { name: 'name', kind: 'string' },
    { name: 'imageUrl', kind: 'string' },
    { name: 'size', kind: 'string' },
    { name: 'shape', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {},
  acceptsChildren: false,
  parts: ['root', 'image', 'initials', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      name: 'Markus Ahling',
      // Relative so catalog sweeps never make a cross-origin privacy request.
      // Ships as tools/preview-assets/avatar-preview.png; every builder that
      // writes this catalog out to a page (the visual harness, the docs
      // site) stages a copy next to it so this resolves rather than 404s —
      // see tools/visual/page.ts's PREVIEW_ASSETS_DIR. The initials remain
      // the visual fallback if that ever fails.
      imageUrl: avatarPreviewReference,
      size: 'md',
      shape: 'circle',
      state: 'ready',
    },
  },
  render: ({ props }) => html`
    <aui-avatar
      name=${String(props.name ?? '')}
      image-url=${String(props.imageUrl ?? '')}
      size=${String(props.size ?? 'md')}
      shape=${String(props.shape ?? 'circle')}
      state=${String(props.state ?? 'ready')}
    ></aui-avatar>
  `,
});

registerComponent(AvatarEntry);

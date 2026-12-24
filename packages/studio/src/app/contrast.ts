import { compositeOver, contrastRatio, deriveAccentTextColor, deriveOnColor } from '@ahling_dev/agent-ui-tokens';

/** Reads the theme's colours as the browser paints them, and finds the pairs that are hard to read. */

type Paint = { readonly hex: string; readonly alpha: number };

export type ContrastProblem = {
  readonly token: string;
  readonly message: string;
  /** The nearest colour that can be read there. */
  readonly fix: string;
};

const READABLE = 4.5;
const PAIRS: readonly { readonly token: string; readonly label: string; readonly on: readonly string[] }[] = [
  { token: '--aui-text', label: 'Text', on: ['--aui-surface-base', '--aui-surface-raised'] },
  { token: '--aui-text-soft', label: 'Soft text', on: ['--aui-surface-base', '--aui-surface-raised'] },
  { token: '--aui-text-muted', label: 'Muted text', on: ['--aui-surface-base', '--aui-surface-raised'] },
  { token: '--aui-color-primary-text', label: 'Accent text', on: ['--aui-surface-base', '--aui-surface-raised'] },
  { token: '--aui-color-on-primary', label: 'Text on the accent color', on: ['--aui-color-primary'] },
  { token: '--aui-color-danger', label: 'Danger text', on: ['--aui-surface-base', '--aui-surface-raised'] },
  { token: '--aui-color-warning-text', label: 'Warning text', on: ['--aui-surface-base', '--aui-surface-raised'] },
];

export class ColorReader {
  readonly #probe = document.createElement('span');
  readonly #pixel = document.createElement('canvas').getContext('2d', { willReadFrequently: true });

  constructor() {
    this.#probe.hidden = true;
  }

  /** What a CSS colour comes out as inside `host`, with every variable and mix worked out. */
  read(host: HTMLElement, value: string): Paint | undefined {
    const pixel = this.#pixel;
    if (!pixel) return undefined;
    this.#probe.style.color = '';
    this.#probe.style.color = value;
    host.append(this.#probe);
    const painted = getComputedStyle(this.#probe).color;
    this.#probe.remove();
    pixel.clearRect(0, 0, 1, 1);
    pixel.fillStyle = painted;
    pixel.fillRect(0, 0, 1, 1);
    const [red = 0, green = 0, blue = 0, alpha = 0] = pixel.getImageData(0, 0, 1, 1).data;
    return { hex: `#${[red, green, blue].map((part) => part.toString(16).padStart(2, '0')).join('')}`, alpha: alpha / 255 };
  }

  token(host: HTMLElement, name: string): Paint | undefined {
    return this.read(host, `var(${name})`);
  }
}

function over(paint: Paint, ground: string): string {
  return paint.alpha >= 1 ? paint.hex : compositeOver(paint.hex, ground, paint.alpha);
}

export function contrastProblems(host: HTMLElement, reader: ColorReader): readonly ContrastProblem[] {
  const base = reader.token(host, '--aui-surface-base')?.hex;
  if (!base) return [];
  return PAIRS.flatMap(({ token, label, on }): readonly ContrastProblem[] => {
    const words = reader.token(host, token);
    const grounds = on.flatMap((name) => {
      const ground = reader.token(host, name);
      return ground ? [over(ground, base)] : [];
    });
    if (!words || grounds.length === 0) return [];
    const ratio = Math.min(...grounds.map((ground) => contrastRatio(over(words, ground), ground)));
    if (ratio >= READABLE) return [];
    const fix = token === '--aui-color-on-primary' ? deriveOnColor(grounds[0]!) : deriveAccentTextColor(words.hex, grounds);
    return [{ token, message: `${label} is hard to read: ${ratio.toFixed(1)} to 1, and it needs ${READABLE}.`, fix }];
  });
}

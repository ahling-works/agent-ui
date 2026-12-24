/**
 * Which way round a host's own scales run.
 *
 * The MCP Apps spec names a primary, secondary and tertiary background and
 * border, and says nothing about their order. Its reference host makes primary
 * the page and secondary a step lighter in a dark theme, with secondary the
 * stronger border. Claude's dark theme makes primary the lightest background,
 * and its primary border is the strongest. Read the wrong way, a card is a dark
 * hole in a gray page. So the order is measured from the values a host sends,
 * and the tokens adapter reads the two attributes.
 */
type Theme = 'light' | 'dark';
type Variables = Readonly<Record<string, string>>;
type Color = { readonly brightness: number; readonly alpha: number };

export type HostOrder = {
  readonly surfaces?: 'primary-lightest';
  readonly lines?: 'primary-strongest';
};

const PART = String.raw`((?:[^(),]|\([^)]*\))+)`;
const THEME_PAIR = new RegExp(String.raw`^light-dark\(${PART},${PART}\)$`);
const HEX = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const RGB = /^rgba?\(([^()]+)\)$/i;

function color(red: number, green: number, blue: number, alpha = 1): Color | undefined {
  const brightness = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  return Number.isFinite(brightness) && Number.isFinite(alpha) ? { brightness, alpha } : undefined;
}

function readHex(value: string): Color | undefined {
  const digits = value.length < 6 ? value.slice(1).replace(/./g, '$&$&') : value.slice(1);
  const [red, green, blue, alpha = 255] = digits.match(/../g)!.map((pair) => Number.parseInt(pair, 16));
  return color(red!, green!, blue!, alpha / 255);
}

/** One part of `rgb()`: a number, or a percentage of the most it can be. */
function readPart(part: string | undefined, most: number): number | undefined {
  if (part === undefined) return undefined;
  return part.endsWith('%') ? (Number(part.slice(0, -1)) / 100) * most : Number(part);
}

/** A color this can compare, or nothing for a notation it does not read. */
function readColor(value: string | undefined, theme: Theme): Color | undefined {
  const text = value?.trim() ?? '';
  const pair = THEME_PAIR.exec(text);
  const own = (pair ? pair[theme === 'light' ? 1 : 2]! : text).trim();
  if (HEX.test(own)) return readHex(own);
  const parts = RGB.exec(own)?.[1]?.split(/[\s,/]+/).filter(Boolean) ?? [];
  const [red, green, blue] = parts.map((part) => readPart(part, 255));
  return color(red!, green!, blue!, readPart(parts[3], 1));
}

/** A background to compare by. A see-through one shows whatever is behind it, so it says nothing. */
function opaque(background: Color | undefined): Color | undefined {
  return background?.alpha === 1 ? background : undefined;
}

export function readHostOrder(variables: Variables, theme: Theme): HostOrder {
  const read = (name: string): Color | undefined => readColor(variables[`--color-${name}`], theme);
  const page = opaque(read('background-primary'));
  const card = opaque(read('background-secondary'));
  const ground = page?.brightness ?? (theme === 'light' ? 255 : 0);
  const strength = (line: Color | undefined): number => (line ? line.alpha * Math.abs(line.brightness - ground) : 0);
  const [primary, secondary] = [read('border-primary'), read('border-secondary')];
  return {
    ...(theme === 'dark' && page && card && page.brightness > card.brightness ? { surfaces: 'primary-lightest' } : {}),
    ...(primary && secondary && strength(primary) > strength(secondary) ? { lines: 'primary-strongest' } : {}),
  };
}

export function applyHostOrder(surface: HTMLElement, context: { readonly variables: Variables; readonly theme: Theme }): void {
  const { surfaces, lines } = readHostOrder(context.variables, context.theme);
  surface.toggleAttribute('data-host-surfaces', surfaces !== undefined);
  surface.toggleAttribute('data-host-lines', lines !== undefined);
  if (surfaces) surface.setAttribute('data-host-surfaces', surfaces);
  if (lines) surface.setAttribute('data-host-lines', lines);
}

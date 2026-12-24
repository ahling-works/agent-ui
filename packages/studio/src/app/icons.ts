import { svg, type SVGTemplateResult } from 'lit';

/** One drawn set: a 16px grid, one stroke width, round ends. */
const PATHS = {
  add: 'M8 3v10M3 8h10',
  search: 'M7 11.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9ZM10.5 10.5 14 14',
  undo: 'M5.5 3 2.5 6l3 3M2.5 6h7a4 4 0 0 1 0 8H7',
  redo: 'M10.5 3l3 3-3 3M13.5 6h-7a4 4 0 0 0 0 8H9',
  duplicate: 'M5.5 5.5v-3h8v8h-3M2.5 5.5h8v8h-8z',
  remove: 'M3 4.5h10M6.5 4.5v-2h3v2M4.5 4.5l.5 9h6l.5-9',
  up: 'M8 13V3M4 7l4-4 4 4',
  down: 'M8 3v10M4 9l4 4 4-4',
  expand: 'M9.5 2.5h4v4M13.5 2.5l-5 5M6.5 13.5h-4v-4M2.5 13.5l5-5',
  collapse: 'M13 6.5H9.5V3M9.5 6.5l4-4M3 9.5h3.5V13M6.5 9.5l-4 4',
  open: 'M4 6l4 4 4-4',
  close: 'M4 4l8 8M12 4l-8 8',
  send: 'M8 13V3M4 7l4-4 4 4',
  parts: 'M2.5 2.5H7V7H2.5zM9 2.5h4.5V7H9zM2.5 9H7v4.5H2.5zM9 9h4.5v4.5H9z',
  outline: 'M2.5 4h11M5.5 8h8M5.5 12h8',
  settings: 'M2.5 5H8M11.5 5h2M11.5 5A1.75 1.75 0 1 1 8 5a1.75 1.75 0 0 1 3.5 0ZM13.5 11H8M4.5 11h-2M8 11a1.75 1.75 0 1 1-3.5 0A1.75 1.75 0 0 1 8 11Z',
  theme: 'M8 2.2s4.5 4.4 4.5 7.3a4.5 4.5 0 0 1-9 0C3.5 6.6 8 2.2 8 2.2ZM5.8 9.8A2.3 2.3 0 0 0 8 12',
  try: 'M5 3l7.5 5L5 13z',
  export: 'M8 10V2.5M5 5.5l3-3 3 3M3 9.5v4h10v-4',
  write: 'M3 13l.8-3.2 6.7-6.7a1.3 1.3 0 0 1 1.8 0l.6.6a1.3 1.3 0 0 1 0 1.8l-6.7 6.7L3 13Z',
  stop: 'M4.5 4.5h7v7h-7z',
  attention: 'M8 5v4M8 11.5v.01M8 2 1.5 13.5h13z',
} as const;

export type IconName = keyof typeof PATHS;

export function icon(name: IconName): SVGTemplateResult {
  return svg`<svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><path d=${PATHS[name]}></path></svg>`;
}

/** The files a recipe can leave the builder as. Read by both the server and the app. */

export const EXPORT_FORMATS = ['page', 'typescript', 'python', 'a2ui'] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

const ENDINGS: Readonly<Record<ExportFormat, string>> = { page: '.html', typescript: '.ts', python: '.py', a2ui: '.a2ui.json' };

export function exportEnding(format: ExportFormat): string {
  return ENDINGS[format];
}

/** Where a recipe goes unless the person says otherwise. Python modules cannot contain a hyphen. */
export function exportFileName(name: string, format: ExportFormat): string {
  const stem = name || 'recipe';
  return `${format === 'python' ? stem.replaceAll('-', '_') : stem}${ENDINGS[format]}`;
}

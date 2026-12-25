import * as z from 'zod';
import { limitedText, wholeNumber } from '@ahling_dev/agent-ui-core/prop-schemas';
const text = limitedText().max(512).regex(/^[^\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]*$/);
export const workbookSchema = z.object({
    title: text.min(1).refine(value => value.trim().length > 0), subtitle: text.default(''),
    output: z.enum(['table', 'dashboard']).optional(),
    theme: z.enum(['executive', 'modern', 'analytical']).default('executive'),
    layout: z.enum(['balanced', 'spotlight', 'report']).default('balanced'),
    sheets: z.array(z.object({
        name: limitedText().min(1).max(31), note: text.default(''),
        table: z.object({ columns: z.array(text.min(1)).min(1).max(32), rows: z.array(z.array(text).max(32)).max(4096) }),
        columns: z.array(z.object({ index: wholeNumber().min(0).max(31),
            kind: z.enum(['auto', 'text', 'number', 'currency', 'percentage', 'date']).default('auto'),
            unit: text.default(''), decimals: wholeNumber().min(0).max(6).default(2),
            width: z.number().min(10).max(80).nullish(), emphasis: z.enum(['none', 'dataBar', 'colorScale']).default('none'), total: z.boolean().default(false),
        })).max(32).nullish(),
    })).min(1).max(8),
    cards: z.array(z.object({ label: text, sheet: text, row: wholeNumber().min(0), column: wholeNumber().min(0).max(31), note: text.default(''), tone: z.enum(['neutral', 'positive', 'warning', 'negative']).default('neutral') })).max(12).nullish(),
    charts: z.array(z.object({ sheet: text, chart: z.object({ kind: z.enum(['bar', 'horizontalBar', 'stackedBar', 'line', 'area', 'pie', 'doughnut']), title: text, categoryColumn: wholeNumber().min(0).max(31), valueColumns: z.array(wholeNumber().min(0).max(31)).min(1).max(8), showLegend: z.boolean().default(true), showDataLabels: z.boolean().default(false) }) })).max(8).nullish(),
});
export type WorkbookDesign = z.infer<typeof workbookSchema>;
export type WorkbookSheet = WorkbookDesign['sheets'][number];
export type WorkbookChart = NonNullable<WorkbookDesign['charts']>[number];
export type WorkbookColumn = NonNullable<WorkbookSheet['columns']>[number];
export function validWorkbook(value: unknown): WorkbookDesign | undefined {
    const parsed = workbookSchema.safeParse(value);
    if (!parsed.success)
        return undefined;
    const w = parsed.data;
    const names = new Set<string>();
    let count = 0;
    for (const s of w.sheets) {
        if (names.has(s.name.toLowerCase()) || /[\[\]:*?/\\\x00-\x1f]/.test(s.name) || /^_chart|^dashboard$/i.test(s.name) || s.name.trim() !== s.name || s.name.startsWith("'") || s.name.endsWith("'"))
            return undefined;
        names.add(s.name.toLowerCase());
        count += s.table.rows.length;
        if (count > 4096 || s.table.columns.some(c => !c.trim()) || new Set(s.table.columns.map(c => c.toLowerCase())).size !== s.table.columns.length || s.table.rows.some(r => r.length > s.table.columns.length))
            return undefined;
        const cols = new Set<number>();
        for (const c of s.columns ?? []) {
            if (cols.has(c.index) || c.index >= s.table.columns.length || c.kind === 'currency' && !['USD', 'EUR', 'GBP'].includes(c.unit) || c.total && !['number', 'currency'].includes(c.kind) || c.emphasis !== 'none' && !['number', 'currency', 'percentage'].includes(c.kind))
                return undefined;
            cols.add(c.index);
        }
    }
    for (const c of w.cards ?? []) {
        const s = w.sheets.find(s => s.name === c.sheet);
        if (!s || c.row >= s.table.rows.length || c.column >= s.table.columns.length)
            return undefined;
    }
    for (const c of w.charts ?? []) {
        const s = w.sheets.find(s => s.name === c.sheet);
        if (!s || c.chart.categoryColumn >= s.table.columns.length || c.chart.valueColumns.some(i => i >= s.table.columns.length || i === c.chart.categoryColumn) || new Set(c.chart.valueColumns).size !== c.chart.valueColumns.length)
            return undefined;
    }
    return w;
}
export function numeric(value: string, column?: WorkbookColumn): number | null {
    if (column?.kind === 'text' || column?.kind === 'date')
        return null;
    let t = value.trim(), kind = 'number', unit = '';
    const negative = t.startsWith('(') && t.endsWith(')');
    if (negative)
        t = t.slice(1, -1).trim();
    if (/^[\$\u20ac\u00a3]/.test(t)) {
        kind = 'currency';
        unit = t[0] === '$' ? 'USD' : t[0] === '\u20ac' ? 'EUR' : 'GBP';
        t = t.slice(1).trim();
    }
    else if (t.endsWith('%')) {
        kind = 'percentage';
        t = t.slice(0, -1).trim();
    }
    if (!/^[+-]?(?:[0-9]+|[1-9][0-9]{0,2}(?:,[0-9]{3})+)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?$/.test(t) || negative && /^[+-]/.test(t) || /^[+-]?0[0-9]/.test(t))
        return null;
    const digits = t.split(/[eE]/)[0]!.replace(/[^0-9]/g, '').replace(/^0+/, '');
    if (digits.length > 15)
        return null;
    if (column && column.kind !== 'auto' && kind !== 'number' && (kind !== column.kind || kind === 'currency' && unit !== column.unit))
        return null;
    let n = Number(t.replaceAll(',', ''));
    if (negative)
        n = -n;
    if (kind === 'percentage')
        n /= 100;
    return Number.isFinite(n) && !(n === 0 && /[1-9]/.test(digits)) ? n : null;
}
export function display(value: string, column?: WorkbookColumn): string {
    const n = numeric(value, column);
    if (n === null || !column || column.kind === 'auto')
        return value;
    return new Intl.NumberFormat('en-US', { minimumFractionDigits: column.decimals, maximumFractionDigits: column.decimals, ...(column.kind === 'currency' ? { style: 'currency', currency: column.unit } : column.kind === 'percentage' ? { style: 'percent' } : {}) }).format(n);
}
/** Match the exporter's inferred units; absent observations never supply a unit. */
export function chartUnits(sheet: WorkbookSheet, columns: number[]): Set<string> {
    const units = new Set<string>();
    for (const index of columns) {
        const format = sheet.columns?.find(c => c.index === index);
        if (format && format.kind !== 'auto')
            units.add(format.kind + ':' + format.unit);
        else
            for (const row of sheet.table.rows) {
                const value = row[index] ?? '';
                if (numeric(value) === null)
                    continue;
                units.add(value.includes('$') ? 'auto:USD' : value.includes('€') ? 'auto:EUR' : value.includes('£') ? 'auto:GBP' : value.includes('%') ? 'auto:percentage' : 'auto:number');
            }
    }
    return units;
}
export const SAMPLE_WORKBOOK: WorkbookDesign = workbookSchema.parse({ title: 'September performance', subtitle: 'Illustrative preview', sheets: [{ name: 'Sales', table: { columns: ['Region', 'Revenue'], rows: [['North', '12000'], ['South', '9000'], ['West', '7000']] }, columns: [{ index: 1, kind: 'currency', unit: 'USD', decimals: 0 }] }], cards: [{ label: 'North revenue', sheet: 'Sales', row: 0, column: 1, note: 'Illustrative data' }], charts: [{ sheet: 'Sales', chart: { kind: 'bar', title: 'Revenue by region', categoryColumn: 0, valueColumns: [1] } }] });

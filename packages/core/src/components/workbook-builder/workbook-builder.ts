import { artifactContextProp, artifactContextDetail, validArtifactContext, type ArtifactContext } from '../../artifact-context.js';
import { html, css, unsafeCSS, nothing, type PropertyValues } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { stateStyles } from '../../state-styles.js';
import { builderMotion } from '../../builder-motion.js';
import { SurfaceElement, type SurfaceStateCopy } from '@ahling_dev/agent-ui-core/surface-element';
import type { SurfaceState } from '../../states.js';
import '@ahling_dev/agent-ui-core/components/button';
import '@ahling_dev/agent-ui-core/components/select';
import '@ahling_dev/agent-ui-core/components/stat-tile';
import { workbookSchema, validWorkbook, numeric, display, chartUnits, SAMPLE_WORKBOOK, type WorkbookDesign, type WorkbookSheet, type WorkbookChart } from './workbook-model.js';
import { renderWorkbookPlot } from './workbook-plot.js';
import { OFFICE_WORKBOOK_CANVAS, OFFICE_WORKBOOK_SERIES, OFFICE_WORKBOOK_THEMES } from '@ahling_dev/agent-ui-tokens';
import {
  displayModeProp,
  expandableProp,
  expandRequestedEvent,
  renderExpandControl,
  type DisplayMode,
} from '@ahling_dev/agent-ui-core/expandable';
import { expandControlStyles } from '../../expandable-styles.js';
import styles from './workbook-builder.css?inline';
export { workbookSchema } from './workbook-model.js';
export type { WorkbookDesign, WorkbookSheet, WorkbookChart, WorkbookColumn } from './workbook-model.js';
const STATE_COPY = { loading: { title: 'Preparing your workbook' }, streaming: { title: 'Receiving the workbook' }, empty: { title: 'No workbook to design', detail: 'Create a workbook to begin.', action: 'Create workbook' }, error: { title: 'Could not read this workbook', detail: 'Check the workbook content and its revision details.' }, offline: { title: 'Workbook editing is paused', detail: 'Reconnect to continue.' }, ready: { title: 'Workbook builder' } } as const;
const themes = [{ value: 'executive', label: 'Executive' }, { value: 'modern', label: 'Modern' }, { value: 'analytical', label: 'Analytical' }];
const layouts = [{ value: 'balanced', label: 'Grid' }, { value: 'spotlight', label: 'Feature' }, { value: 'report', label: 'Report' }];
const kinds = [{ value: 'bar', label: 'Column' }, { value: 'horizontalBar', label: 'Horizontal bar' }, { value: 'stackedBar', label: 'Stacked column' }, { value: 'line', label: 'Line' }, { value: 'area', label: 'Area' }, { value: 'pie', label: 'Pie' }, { value: 'doughnut', label: 'Doughnut' }];
@customElement('aui-workbook-builder')
export class WorkbookBuilder extends SurfaceElement {
    static override styles = [stateStyles, builderMotion, expandControlStyles, css `${unsafeCSS(styles)}`];
    static override stateCopy: SurfaceStateCopy = STATE_COPY;
    protected override get reservesReadyBox() { return true; }
    @property({ attribute: false })
    accessor workbook: WorkbookDesign | undefined;
  /** Opaque host revision and selection handles; never reflected into HTML. */
  @property({ attribute: false }) accessor artifactContext: ArtifactContext | undefined;
    @property({ type: Boolean })
    accessor disabled = false;

    /** Whether this surface offers a control that asks the host for a full canvas. */
    @property({ type: Boolean }) accessor expandable = false;

    /**
     * How much room the host has given this surface. Reflected: inline the
     * authoring box is bounded by the column it was dropped into, and that
     * bound is exactly what a person is escaping when they ask for the canvas.
     */
    @property({ type: String, attribute: 'display-mode', reflect: true })
    accessor displayMode: DisplayMode = 'inline';
    @state()
    private accessor selected = 0;
    @state() private accessor designPage: 'look' | 'chart' | 'more' = 'look';
    @state() private accessor panel: 'preview' | 'chart' | 'design' | 'data' = 'preview';
    @state() private accessor overviewPage = 0;
    @state()
    private accessor undoStack: WorkbookDesign[] = [];
    @state()
    private accessor dataSheet = '';
    @state() private accessor dataPage = 0;
    @state() private accessor awaitingHost = false;
    @state() private accessor optimistic: WorkbookDesign | undefined;
    private confirmed: WorkbookDesign | undefined;
    private pending: string[] = [];
    private typingKey = '';
  private renderedContext = '';
  private renderedInput: unknown;
  private awaitingContextContent = false;
    private get blocked() { return this.disabled || this.state !== 'ready' || !validArtifactContext(this.artifactContext) || this.awaitingContextContent; }
    protected override willUpdate(changed: PropertyValues) {
      this.renderedContext = JSON.stringify(this.artifactContext);
      this.renderedInput = this.workbook;
      if (changed.has('artifactContext')) {
        const previous = changed.get('artifactContext') as ArtifactContext | undefined;
        const changedArtifact = previous?.artifactId !== this.artifactContext?.artifactId;
        const changedRevision = previous?.baseVersion !== this.artifactContext?.baseVersion;
        const acknowledged = this.pending.includes(JSON.stringify(this.workbook));
        if (changedArtifact) { this.selected = 0; this.dataSheet = ''; this.dataPage = 0; this.overviewPage = 0; }
        if ((changedArtifact || changedRevision) && !changed.has('workbook')) this.awaitingContextContent = true;
        if (changedArtifact || (changedRevision && !acknowledged)) {
          this.undoStack = [];
          this.optimistic = undefined;
          this.pending = [];
          this.awaitingHost = false;
          this.typingKey = '';
        }
      }
 if (changed.has('workbook')) {
      this.awaitingContextContent = false;
        const accepted = validWorkbook(this.workbook);
        this.confirmed = accepted;
        if (!accepted) { this.optimistic = undefined; this.pending = []; this.awaitingHost = false; return; }
        const identity = JSON.stringify(accepted);
        const matched = this.pending.indexOf(identity);
        if (matched < 0 && this.pending.length) { this.optimistic = undefined; this.pending = []; }
        else if (matched >= 0) this.pending.splice(0, matched + 1);
        if (JSON.stringify(this.optimistic) === identity) this.optimistic = undefined;
        this.awaitingHost = this.pending.length > 0;
    } }
    protected override get stateKind(): SurfaceState {
    if (!validArtifactContext(this.artifactContext) || this.awaitingContextContent) return 'error';
        const supplied = super.stateKind;
        return supplied === 'ready' && !this.confirmed ? (this.workbook === undefined ? 'empty' : 'error') : supplied;
    }
    private change(edit: (w: WorkbookDesign) => void, undo = false, typing = '') {
      if (this.renderedContext !== JSON.stringify(this.artifactContext) || this.renderedInput !== this.workbook) return;
        if (this.blocked || this.state !== 'ready' || !this.confirmed)
            return;
        const before = this.optimistic ?? this.confirmed;
        const w = structuredClone(before);
        edit(w);
        const valid = validWorkbook(w);
        if (!valid)
            return;
        if (!undo && (!typing || typing !== this.typingKey))
            this.undoStack = [...this.undoStack.slice(-19), structuredClone(before)];
        this.typingKey = typing;
        this.optimistic = valid;
        this.awaitingHost = true;
        this.pending.push(JSON.stringify(valid));
        this.dispatchEvent(new CustomEvent('aui-workbook-builder-change-requested', { detail: { workbook: valid, ...artifactContextDetail(this.artifactContext) }, bubbles: true, composed: true }));
    }
    private endTyping() { this.typingKey = ''; }
    private select(label: string, value: string, options: {
        value: string;
        label: string;
    }[], choose: (value: string) => void) { return html `<label>${label}<aui-select label=${label} .value=${value} .options=${options} ?disabled=${this.blocked} state="ready" @aui-select-changed=${(e: CustomEvent<{
        value: string;
    }>) => { e.stopPropagation(); choose(e.detail.value); }}></aui-select></label>`; }
    private button(label: string, click: () => void, disabled = false, primary = false, small = false, pressed: boolean | null = null) { return html `<aui-button label=${label} variant=${primary?'solid':'outline'} tone="neutral" size=${small?'sm':'md'} .pressed=${pressed} ?disabled=${disabled || this.blocked} @click=${(e: Event) => { e.stopPropagation(); if (!disabled && !this.blocked)
        click(); }}>${label}</aui-button>`; }
    private editChart(index: number, edit: (c: WorkbookChart) => void) { this.change(w => edit(w.charts![index]!)); }
    private move(index: number, direction: number) { this.change(w => { const a = w.charts!, next = index + direction; if (next < 0 || next >= a.length)
        return; [a[index], a[next]] = [a[next]!, a[index]!]; this.selected = next; }); }
    private chartSource(w: WorkbookDesign) {
        for (const sheet of w.sheets) {
            const axes = this.chartAxes(sheet);
            if (axes) return { sheet, ...axes };
        }
        return undefined;
    }
    private numericColumns(sheet: WorkbookSheet, exclude = -1) {
        return sheet.table.columns.flatMap((name, i) => i !== exclude && sheet.table.rows.some(row => numeric(row[i] ?? '', sheet.columns?.find(column => column.index === i)) !== null) ? [{ value: String(i), label: name }] : []);
    }
    private chartAxes(sheet: WorkbookSheet) {
        const values = this.numericColumns(sheet);
        if (!values.length) return undefined;
        const column = Number(values[0]!.value);
        const numericIndexes = new Set(values.map(option => Number(option.value)));
        const category = sheet.table.columns.findIndex((_, i) => i !== column && !numericIndexes.has(i));
        return { category: category >= 0 ? category : sheet.table.columns.findIndex((_, i) => i !== column), column };
    }
    private addChart() { this.change(w => { const source = this.chartSource(w); if (!source)
        return; const { sheet: s, category, column: col } = source; w.charts ??= []; if (w.charts.length >= 8)
        return; w.charts.push({ sheet: s.name, chart: { kind: 'bar', title: s.table.columns[col] + ' by ' + s.table.columns[category], categoryColumn: category, valueColumns: [col], showLegend: true, showDataLabels: false } }); this.selected = w.charts.length - 1; }); }
    private plot(source: WorkbookSheet, item: WorkbookChart, valueTable = true) {
        const c = item.chart;
        const categories = source.table.rows.map(r => r[c.categoryColumn] ?? '');
        const series = c.valueColumns.map(col => ({ name: source.table.columns[col]!, values: source.table.rows.map(r => numeric(r[col] ?? '', source.columns?.find(f => f.index === col))) }));
        const units = chartUnits(source, c.valueColumns);
        if (units.size > 1)
            return html `<p class="warning">Choose separate charts for different units.</p>`;
        if (series.some(s => s.values.every(v => v === null)))
            return html `<p class="warning">No numeric observations for this chart.</p>`;
        return renderWorkbookPlot(categories, series, c.kind, c.showLegend, c.showDataLabels, valueTable);
    }
    private officeStyle(w: WorkbookDesign) {
        const theme = OFFICE_WORKBOOK_THEMES[w.theme];
        const canvas = OFFICE_WORKBOOK_CANVAS;
        return [`--aui-text:${theme.ink}`, `--aui-text-soft:${canvas.muted}`, `--aui-surface-raised:${canvas.surface}`, `--aui-surface-soft:${canvas.soft}`, `--aui-line-subtle:${canvas.line}`, `--aui-series-1:${theme.accent}`, ...OFFICE_WORKBOOK_SERIES.map((value,index)=>`--aui-series-${index+2}:${value}`)].join(';');
    }
    private output(w: WorkbookDesign): 'table' | 'dashboard' {
        return w.output ?? ((w.cards?.length || w.charts?.length) ? 'dashboard' : 'table');
    }
    private overviewLabel(w: WorkbookDesign) {
        return this.output(w) === 'table' ? 'Back to preview' : 'Dashboard overview';
    }
    private undo() {
        const last = this.undoStack.at(-1);
        if (!last) return;
        this.undoStack = this.undoStack.slice(0, -1);
        this.change(d => Object.assign(d, last), true);
        this.selected = 0;
    }

    private overview(w: WorkbookDesign, selectedSheet?: WorkbookSheet) {
        if (selectedSheet || this.output(w) === 'table') {
            const sheet = selectedSheet ?? w.sheets[0]!;
            const columns = sheet.table.columns;
            return html`<div class="table-overview" style=${this.officeStyle(w)}>
                <div class="table-overview-heading"><strong>${sheet.name}</strong><span>${sheet.table.rows.length} rows · ${sheet.table.columns.length} columns</span></div>
                <div class="table-overview-scroll" role="region" aria-label="Source table preview" tabindex="0"><table><thead><tr>${columns.map(column=>html`<th scope="col">${column}</th>`)}</tr></thead>
                <tbody>${sheet.table.rows.slice(0,5).map(row=>html`<tr>${columns.map((_,index)=>html`<td>${row[index]??''}</td>`)}</tr>`)}</tbody></table></div>
                <p class="hint">Previewing ${Math.min(5, sheet.table.rows.length)} of ${sheet.table.rows.length} rows. Open source data to edit the sheet.</p>
            </div>`;
        }
        const count = Math.max(1, Math.ceil((w.cards?.length ?? 0) / 3), Math.ceil((w.charts?.length ?? 0) / 4));
        const page = Math.min(this.overviewPage, count - 1);
        return html`<div class=${`overview ${w.layout}`} style=${this.officeStyle(w)}>
            ${(w.cards?.length??0)>0 ? html`<div class="kpi-row">${(w.cards??[]).slice(page*3,page*3+3).map(c=>{const s=w.sheets.find(s=>s.name===c.sheet)!;return html`<div class="kpi" title=${c.label}><span>${c.label}</span><strong>${display(s.table.rows[c.row]![c.column]??'',s.columns?.find(f=>f.index===c.column))||'Not available'}</strong></div>`;})}</div>` : nothing}
            <div class="chart-grid">${(w.charts??[]).slice(page*4,page*4+4).map((item,offset)=>html`<button type="button" class="chart-thumbnail" aria-label=${`Inspect ${item.chart.title}`} ?disabled=${this.blocked} @click=${()=>{this.selected=page*4+offset;this.panel='chart';}}>
                <span class="thumbnail-heading"><strong>${item.chart.title}</strong><span>Inspect</span></span>
                <span class="thumbnail-plot" aria-hidden="true">${this.plot(w.sheets.find(s=>s.name===item.sheet)!,{...item,chart:{...item.chart,showLegend:false,showDataLabels:false}},false)}</span>
            </button>`)}</div>
            ${count>1?html`<div class="overview-pager">${this.button('Previous',()=>{this.overviewPage=page-1;},page===0,false,true)}<span>Overview ${page+1}/${count}</span>${this.button('Next',()=>{this.overviewPage=page+1;},page+1>=count,false,true)}</div>`:nothing}
            ${!w.charts?.length?html`<p class="hint">Your KPI summary and source sheets are ready. Customize to add charts.</p>`:nothing}
        </div>`;
    }

    private renderDesign(w: WorkbookDesign, item: WorkbookChart | undefined, index: number) {
        const page = this.designPage;
        const current = page;
        const source = item ? w.sheets.find(s=>s.name===item.sheet)! : undefined;
        return html`<div class="designer">
            <nav aria-label="Customize workbook">${(['look','chart','more'] as const).map(p=>this.button(p==='look'?'Look':p==='chart'?'Chart':'More',()=>{this.designPage=p;},false,p===current,true,p===current))}</nav>
            <div class="design-page">
                ${page==='look' ? html`<div class="design-grid">
                    <fieldset class="output-choice wide"><legend>Workbook type</legend>
                        ${this.button('Styled table',()=>this.change(d=>{d.output='table';}),false,false,true,this.output(w)==='table')}
                        ${this.button('KPI dashboard',()=>this.change(d=>{d.output='dashboard';}),false,false,true,this.output(w)==='dashboard')}
                    </fieldset>
                    ${this.select('Look',w.theme,themes,v=>this.change(d=>{d.theme=v as WorkbookDesign['theme'];}))}
                    ${this.select('Layout',w.layout,layouts,v=>this.change(d=>{d.layout=v as WorkbookDesign['layout'];}))}
                </div>` : page==='chart' ? item ? html`<div class="design-grid">
                    ${this.select('Chart type',item.chart.kind,kinds.filter(k=>item.chart.valueColumns.length===1||!['pie','doughnut'].includes(k.value)),v=>this.editChart(index,c=>{c.chart.kind=v as WorkbookChart['chart']['kind'];}))}
                    ${this.select('Measure',String(item.chart.valueColumns[0]),this.numericColumns(source!,item.chart.categoryColumn),v=>this.editChart(index,c=>{c.chart.valueColumns=[Number(v)];}))}
                    <div class="checks wide"><label><input type="checkbox" ?disabled=${this.blocked} .checked=${item.chart.showLegend} @change=${(e:Event)=>this.editChart(index,c=>{c.chart.showLegend=(e.target as HTMLInputElement).checked;})}/>Legend</label>
                    <label><input type="checkbox" ?disabled=${this.blocked} .checked=${item.chart.showDataLabels} @change=${(e:Event)=>this.editChart(index,c=>{c.chart.showDataLabels=(e.target as HTMLInputElement).checked;})}/>Values</label></div>
                </div>` : html`<p class="hint">Add a chart to get started.</p>${this.button('Add chart',()=>this.addChart(),!this.chartSource(w))}`
                : html`<div class="design-grid">
                    <label class="wide">Workbook title<input aria-label="Workbook title" maxlength="512" .value=${w.title} ?disabled=${this.blocked} @input=${(e:Event)=>{const value=(e.target as HTMLInputElement).value;if(value.trim())this.change(d=>{d.title=value;},false,'workbook-title');}} @blur=${()=>this.endTyping()}/></label>
                    ${item ? html`
                    <label class="wide">Chart title<input aria-label="Chart title" maxlength="512" .value=${item.chart.title} ?disabled=${this.blocked} @input=${(e:Event)=>this.change(d=>{d.charts![index]!.chart.title=(e.target as HTMLInputElement).value;},false,`chart-title-${index}`)} @blur=${()=>this.endTyping()}/></label>
                    ${this.select('Source sheet',item.sheet,w.sheets.filter(s=>this.chartAxes(s)).map(s=>({value:s.name,label:s.name})),v=>this.editChart(index,c=>{const sheet=w.sheets.find(s=>s.name===v)!;const axes=this.chartAxes(sheet)!;c.sheet=v;c.chart.categoryColumn=axes.category;c.chart.valueColumns=[axes.column];}))}
                    ${this.select('Categories',String(item.chart.categoryColumn),source!.table.columns.flatMap((name,i)=>!item.chart.valueColumns.includes(i)?[{value:String(i),label:name}]:[]),v=>this.editChart(index,c=>{c.chart.categoryColumn=Number(v);}))}
                    ${this.button('Move earlier',()=>this.move(index,-1),index===0,false,true)}
                    ${this.button('Move later',()=>this.move(index,1),index===(w.charts?.length??0)-1,false,true)}
                    ${this.button('Remove chart',()=>this.change(d=>{d.charts?.splice(index,1);this.selected=0;}),false,false,true)}` : nothing}
                    ${this.button('Add chart',()=>this.addChart(),(w.charts?.length??0)>=8||!this.chartSource(w),false,true)}
                </div>`}
            </div>
        </div>`;
    }
    private renderData(w: WorkbookDesign) {
        const sheet = w.sheets.find(s => s.name === this.dataSheet) ?? w.sheets[0]!;
        const first = this.dataPage * 50;
        return html`<div class="data-editor">
            ${w.sheets.length > 1 ? html`<aui-select label="Sheet" .value=${sheet.name} .options=${w.sheets.map(s=>({value:s.name,label:s.name}))} ?disabled=${this.blocked} state="ready" @aui-select-changed=${(e:CustomEvent<{value:string}>)=>{e.stopPropagation();this.dataSheet=e.detail.value;this.dataPage=0;}}></aui-select>` : html`<strong>${sheet.name}</strong>`}
            <div class="table-scroll"><table><thead><tr>${sheet.table.columns.map(col=>html`<th>${col}</th>`)}</tr></thead>
            <tbody>${sheet.table.rows.slice(first,first+50).map((row,offset)=>html`<tr>${sheet.table.columns.map((col,c)=>html`<td><input aria-label=${`${sheet.name}, row ${first+offset+1}, ${col}`} maxlength="512" .value=${row[c]??''} ?disabled=${this.blocked} @input=${(e:Event)=>this.change(d=>{const target=d.sheets.find(s=>s.name===sheet.name)!.table.rows[first+offset]!;while(target.length<=c)target.push('');target[c]=(e.target as HTMLInputElement).value;},false,`cell-${sheet.name}-${first+offset}-${c}`)} @blur=${()=>this.endTyping()}/></td>`)}</tr>`)}</tbody></table></div>
            ${sheet.table.rows.length > 50 ? html`<div class="actions paging">${this.button('Previous rows',()=>{this.dataPage--;},first===0)}<span>${Math.min(first+1,sheet.table.rows.length)}–${Math.min(first+50,sheet.table.rows.length)} of ${sheet.table.rows.length}</span>${this.button('Next rows',()=>{this.dataPage++;},first+50>=sheet.table.rows.length)}</div>` : nothing}
        </div>`;
    }

    private panelSummary(w: WorkbookDesign, index: number, item: WorkbookChart | undefined) {
        const styledTable = this.output(w) === 'table';
        switch (this.panel) {
            case 'preview':
                return styledTable
                    ? `Styled table · ${w.sheets.length} ${w.sheets.length === 1 ? 'sheet' : 'sheets'}`
                    : `${w.cards?.length ?? 0} KPIs · ${w.charts?.length ?? 0} charts · ${w.sheets.length} source sheets`;
            case 'chart':
                return `Chart ${index + 1} of ${w.charts?.length ?? 0} · Select Edit this chart to change it`;
            case 'design':
                return this.designPage === 'chart' && item ? `Chart: ${item.chart.title}` : 'Editing workbook design.';
            case 'data':
                return `Edit a cell to update your ${styledTable ? 'table' : 'dashboard'}.`;
        }
    }

    private renderChartPanel(w: WorkbookDesign, index: number, item: WorkbookChart | undefined) {
        const charts = w.charts ?? [];
        return html`
            ${charts.length > 1 ? html`<div class="chart-picker"><aui-select label="Chart" .value=${String(index)} .options=${charts.map((chart, i) => ({ value: String(i), label: chart.chart.title || `Chart ${i + 1}` }))} ?disabled=${this.blocked} state="ready"
                @aui-select-changed=${(event: CustomEvent<{ value: string }>) => { event.stopPropagation(); this.selected = Number(event.detail.value); }}></aui-select></div>` : nothing}
            ${item ? html`<article class="chart"><strong class="chart-title" title=${item.chart.title}>${item.chart.title}</strong><div class="plot">${this.plot(w.sheets.find(sheet => sheet.name === item.sheet)!, item)}</div></article>`
                : html`<p class="hint">Ready to create. Choose Customize to add a chart or Edit data to change the sheets.</p>`}`;
    }

    private renderEditingPanel(w: WorkbookDesign, index: number, item: WorkbookChart | undefined) {
        const editedSheet = w.sheets.find(sheet => sheet.name === this.dataSheet) ?? w.sheets[0]!;
        const isDesign = this.panel === 'design';
        const editingChart = isDesign && this.designPage === 'chart' && item;
        const livePreview = editingChart
            ? html`<article class="chart" style=${this.officeStyle(w)}><strong class="chart-title">${item.chart.title}</strong><div class="plot">${this.plot(w.sheets.find(sheet => sheet.name === item.sheet)!, item)}</div></article>`
            : this.overview(w, this.panel === 'data' ? editedSheet : undefined);
        return html`<div class="live-preview" aria-label="Live workbook preview">${livePreview}</div>
            <div class="inspector" data-builder-motion="inspector">${isDesign ? this.renderDesign(w, item, index) : this.renderData(w)}</div>`;
    }

    private renderFooter(w: WorkbookDesign) {
        const showOverview = this.panel === 'chart' || this.panel === 'design';
        const editingData = this.panel === 'data';
        const editLabel = this.panel === 'chart' ? 'Edit this chart' : editingData ? this.overviewLabel(w) : 'Edit source data';
        const openEditor = () => {
            if (this.panel === 'chart') {
                this.designPage = 'chart';
                this.panel = 'design';
                return;
            }
            this.panel = editingData ? 'preview' : 'data';
        };
        return html`<footer><div class="actions">
            ${this.button(showOverview ? this.overviewLabel(w) : 'Design workbook', () => { this.panel = showOverview ? 'preview' : 'design'; }, false, true)}
            ${this.button(editLabel, openEditor)}</div>${this.button('Undo', () => this.undo(), this.undoStack.length === 0)}</footer>`;
    }

    protected override renderReady() {
        const w = this.optimistic ?? this.confirmed;
        if (!w) return html`<div class="root placeholder" part="root"></div>`;
        const index = Math.max(0, Math.min(this.selected, (w.charts?.length ?? 1) - 1));
        const item = w.charts?.[index];
        const bodyClass = this.panel === 'preview' || this.panel === 'chart' ? this.panel : 'editing';
        return html`<section class="root ${w.theme}" part="root">
            <header><div><strong class="title" title=${w.title}>${w.title}</strong><p>${this.panelSummary(w, index, item)}</p></div><span class="file-kind">XLSX</span>${renderExpandControl(this, { expandable: this.expandable, displayMode: this.displayMode, surface: w.title, localeKey: 'workbookBuilder', tagBase: 'workbook-builder' })}</header>
            <div class=${`body ${bodyClass} ${(w.cards?.length ?? 0) > 0 ? 'has-metrics' : ''}`} part="canvas">
                ${this.panel === 'preview' ? this.overview(w) : this.panel === 'chart' ? this.renderChartPanel(w, index, item) : this.renderEditingPanel(w, index, item)}
            </div>
            ${this.renderFooter(w)}
        </section>`;
    }

}
export const WorkbookBuilderEntry = defineComponent({
    name: 'WorkbookBuilder', tagName: 'aui-workbook-builder',
    description: 'Let a person adjust an Excel dashboard before creating it. Open with KPI cards and a grid of clickable chart previews; inspect one chart at a readable size when selected. Keep chat compact with paged overviews and focused Look, Chart or More customization panels. Emit a host-controlled workbook change request for every edit. The host validates edits and owns file generation, saving and confirmation. Use the controlled adapter or connect the generated MCP Apps ui:// resource to host tools with the same workbook contract.',
    props: z.object({ artifactContext: artifactContextProp, workbook: workbookSchema.describe('The workbook design and source tables. All indexes are zero-based; explicit percentages may use a percent sign, otherwise percentages are fractions.'), disabled: z.boolean().optional().describe('Prevent editing while the host is generating or after confirmation.'), state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('Which designed state to render.'), expandable: expandableProp, displayMode: displayModeProp }),
    elementProperties: [{ name: 'artifactContext', kind: 'json' }, { name: 'workbook', kind: 'json' }, { name: 'disabled', kind: 'boolean' }, { name: 'state', kind: 'string' }, { name: 'expandable', kind: 'boolean' }, { name: 'displayMode', kind: 'string' }],
    events: { ChangeRequested: { browserName: 'aui-workbook-builder-change-requested', description: 'Propose an updated workbook. Validate and return it as the workbook prop; this event never saves or uploads a file.', detail: z.object({ artifactContext: artifactContextProp, workbook: workbookSchema.describe('Complete proposed workbook, bounded to the authoring contract.') }) }, Expanded: expandRequestedEvent('workbook-builder') },
    acceptsChildren: false, personalization: null, states: STATE_COPY, parts: ['root', 'canvas', 'expand', 'state', 'state-glyph', 'state-action'], preview: { props: { workbook: SAMPLE_WORKBOOK, state: 'ready', expandable: true } },
    render: ({ props, dispatch }) => html `<aui-workbook-builder .artifactContext=${props.artifactContext} .workbook=${props.workbook} ?disabled=${props.disabled === true} state=${String(props.state)} ?expandable=${props.expandable === true} display-mode=${String(props.displayMode ?? 'inline')} @aui-workbook-builder-change-requested=${(e: Event) => dispatch?.((e as CustomEvent).detail)} @aui-workbook-builder-expand-requested=${(e: Event) => dispatch?.((e as CustomEvent).detail)}></aui-workbook-builder>`,
});
registerComponent(WorkbookBuilderEntry);

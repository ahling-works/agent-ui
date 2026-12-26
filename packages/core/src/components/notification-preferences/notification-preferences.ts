import { css, html, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import styles from './notification-preferences.css?inline';

const STATE_COPY = { ready: { title: 'Ready' }, loading: { title: 'Loading' }, streaming: { title: 'Updating' }, empty: { title: 'Nothing to show', action: 'Add one' }, error: { title: 'Could not load this surface', action: 'Retry' }, offline: { title: 'Showing the last available state', action: 'Reconnect' } } as const satisfies SurfaceStateCopy;

@customElement('aui-notification-preferences')
export class NotificationPreferences extends SurfaceElement {
 static override styles=[stateStyles,css`${unsafeCSS(styles)}`];
 static override stateCopy: SurfaceStateCopy=STATE_COPY;
 @property({type:String}) accessor title='';
 @property({type:String}) accessor subtitle='';
 @property({type:String}) accessor status='';
 @property({type:String}) accessor owner='';
 @property({type:String}) accessor date='';
 @property({type:String}) accessor detail='';
 @property({type:Number}) accessor value=0;
 @property({type:Number}) accessor target=100;
 @property({type:Array}) accessor items:readonly unknown[]=[];
 protected override renderReady():TemplateResult {
  const items=this.items as Array<Record<string,unknown>>;
  return html`<section class="root" part="root"><header><div><h2 part="title">${this.title||'NotificationPreferences'}</h2>${this.subtitle?html`<p part="subtitle">${this.subtitle}</p>`:''}</div>${this.status?html`<span class="status" part="status">${this.status}</span>`:''}</header>${this.owner||this.date?html`<div class="meta">${this.owner?html`<span>Owner: ${this.owner}</span>`:''}${this.date?html`<time>${this.date}</time>`:''}</div>`:''}${this.detail?html`<p class="detail" part="detail">${this.detail}</p>`:''}${this.target!==100||this.value!==0?html`<div class="metric"><strong>${this.value}</strong><span>of ${this.target}</span><progress max=${this.target||100} value=${this.value}></progress></div>`:''}<ul part="items">${items.map(item=>html`<li><button type="button" @click=${()=>this.dispatchEvent(new CustomEvent('aui-item-selected',{detail:{item},bubbles:true,composed:true}))}>${String(item.label??item.title??item.name??item.description??item)}</button></li>`)}</ul><slot></slot></section>`;
 }
}
export const NotificationPreferencesEntry=defineComponent({
 name:'NotificationPreferences',tagName:'aui-notification-preferences',description:'A preference surface for channel and urgency controls.',
 props:z.object({title:z.string().optional(),subtitle:z.string().optional(),status:z.string().optional(),owner:z.string().optional(),date:z.string().optional(),detail:z.string().optional(),value:z.number().optional(),target:z.number().optional(),items:z.array(z.any()).optional(),state:z.enum(['loading','streaming','empty','error','offline','ready'])}),
 elementProperties:[{name:'title',kind:'string'},{name:'subtitle',kind:'string'},{name:'status',kind:'string'},{name:'owner',kind:'string'},{name:'date',kind:'string'},{name:'detail',kind:'string'},{name:'value',kind:'number'},{name:'target',kind:'number'},{name:'items',kind:'json'},{name:'state',kind:'string'}],
 events:{ItemSelected:{browserName:'aui-item-selected',description:'Report selection of an item in this workflow surface.',detail:z.object({item:z.any()})}},
 acceptsChildren:true,parts:['root','title','subtitle','status','detail','items','state','state-glyph','state-action'],personalization:null,states:STATE_COPY,preview:{props:{title:'NotificationPreferences',status:'Ready',state:'ready'}},
 render:({props})=>html`<aui-notification-preferences .title=${props.title??''} .subtitle=${props.subtitle??''} .status=${props.status??''} .owner=${props.owner??''} .date=${props.date??''} .detail=${props.detail??''} .value=${props.value??0} .target=${props.target??100} .items=${props.items??[]} state=${props.state}></aui-notification-preferences>`
});
registerComponent(NotificationPreferencesEntry);

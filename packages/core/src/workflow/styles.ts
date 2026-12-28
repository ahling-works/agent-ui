import { css, unsafeCSS, type CSSResult } from 'lit';
import boardCss from '../workflow-board.css?inline';
import surfaceCss from '../workflow-surface.css?inline';
import tableCss from '../workflow-table.css?inline';
import timelineCss from '../workflow-timeline.css?inline';

/** The heading block, the measure and the item rows every workflow component draws. */
export const workflowStyles: CSSResult = css`${unsafeCSS(surfaceCss)}`;
export const boardStyles: CSSResult = css`${unsafeCSS(boardCss)}`;
export const tableStyles: CSSResult = css`${unsafeCSS(tableCss)}`;
export const timelineStyles: CSSResult = css`${unsafeCSS(timelineCss)}`;

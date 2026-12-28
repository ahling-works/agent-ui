import { css, unsafeCSS, type CSSResult, type CSSResultGroup } from 'lit';
import { scrollRegionStyles } from '../controllers/scroll-region-controller.js';
import boardCss from '../workflow-board.css?inline';
import surfaceCss from '../workflow-surface.css?inline';
import tableCss from '../workflow-table.css?inline';
import timelineCss from '../workflow-timeline.css?inline';

/** The heading block, the measure and the item rows every workflow component draws. */
export const workflowStyles: CSSResult = css`${unsafeCSS(surfaceCss)}`;
export const boardStyles: CSSResultGroup = [scrollRegionStyles, css`${unsafeCSS(boardCss)}`];
export const tableStyles: CSSResultGroup = [scrollRegionStyles, css`${unsafeCSS(tableCss)}`];
export const timelineStyles: CSSResult = css`${unsafeCSS(timelineCss)}`;

import { html, nothing, type TemplateResult } from 'lit';

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function metricText(value: unknown, target: unknown): string {
  if (!isFiniteNumber(value)) return isFiniteNumber(target) ? `Target: ${target}` : '';
  return isFiniteNumber(target) ? `${value} of ${target}` : String(value);
}

/**
 * The value and target exactly as sent, with a bar when there is a scale to draw.
 *
 * Only a target above 0 is a scale. The bar stops at its ends, and the text
 * keeps the real numbers when the value lies outside them.
 */
export function renderMetric(value: unknown, target: unknown): TemplateResult | typeof nothing {
  const text = metricText(value, target);
  if (text === '') return nothing;
  const hasScale = isFiniteNumber(value) && isFiniteNumber(target) && target > 0;
  return html`<div class="metric">
    <span class="metric-text">${text}</span>
    ${hasScale
      ? html`<progress max=${target} value=${Math.min(Math.max(value, 0), target)} aria-label=${text}></progress>`
      : nothing}
  </div>`;
}

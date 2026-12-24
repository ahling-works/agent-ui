import { describe, expect, it } from 'vitest';
import { clipMarker, findDropTarget, type DropZone, type Rect } from './drop-target.js';

const rect = (left: number, top: number, width: number, height: number): Rect => ({ left, top, right: left + width, bottom: top + height });
const ROW: DropZone = { parentId: 'row', depth: 1, end: 2, rect: rect(0, 60, 400, 100), children: [{ index: 0, rect: rect(10, 70, 180, 80) }, { index: 1, rect: rect(210, 70, 180, 80) }] };
const ROOT: DropZone = { parentId: 'root', depth: 0, end: 2, rect: rect(0, 0, 400, 300), children: [{ index: 0, rect: rect(0, 0, 400, 50) }, { index: 1, rect: ROW.rect }] };
const at = (x: number, y: number, zones = [ROOT, ROW]) => findDropTarget({ x, y }, zones);

describe('findDropTarget', () => {
  it('reads a column from where the children sit', () => {
    expect(at(200, 10)).toMatchObject({ parentId: 'root', index: 0, shape: 'horizontal' });
    expect(at(200, 45)).toMatchObject({ parentId: 'root', index: 1, shape: 'horizontal' });
    expect(at(200, 280)).toMatchObject({ parentId: 'root', index: 2 });
  });

  it('reads a row the same way, without being told it is one', () => {
    expect(at(30, 110)).toMatchObject({ parentId: 'row', index: 0, shape: 'vertical' });
    expect(at(230, 110)).toMatchObject({ parentId: 'row', index: 1, shape: 'vertical' });
    expect(at(380, 110)).toMatchObject({ parentId: 'row', index: 2, shape: 'vertical' });
  });

  it('places a part beside a full-width group from its edge', () => {
    expect(at(200, 62)).toMatchObject({ parentId: 'root', index: 1 });
    expect(at(200, 158)).toMatchObject({ parentId: 'root', index: 2 });
  });

  it('lands in the named region under the pointer, at its place in the whole parent', () => {
    const half = (slot: string, left: number, children: DropZone['children']): DropZone => ({ parentId: 'split', slot, depth: 1, end: 2, rect: rect(left, 60, 195, 100), children });
    const zones = [ROOT, half('primary', 0, [{ index: 0, rect: rect(5, 65, 185, 40) }, { index: 1, rect: rect(5, 110, 185, 40) }]), half('secondary', 205, [])];
    expect(at(100, 75, zones)).toMatchObject({ parentId: 'split', slot: 'primary', index: 0 });
    expect(at(300, 100, zones)).toMatchObject({ parentId: 'split', slot: 'secondary', index: 2, shape: 'box' });
  });

  it('fills an empty container, and falls back to the top element outside every box', () => {
    const empty: DropZone = { parentId: 'card', depth: 1, end: 0, rect: rect(0, 60, 400, 100), children: [] };
    expect(at(200, 100, [ROOT, empty])).toMatchObject({ parentId: 'card', index: 0, shape: 'box' });
    expect(at(900, 900)?.parentId).toBe('root');
  });

  it('keeps the marker inside the scrolling area', () => {
    const tall: DropZone = { parentId: 'card', depth: 1, end: 0, rect: rect(0, -300, 400, 900), children: [] };
    const target = clipMarker(at(200, 100, [ROOT, tall])!, { left: 0, top: 50, right: 400, bottom: 500 });
    expect(target).toMatchObject({ parentId: 'card', marker: { top: 50, bottom: 500 } });
  });
});

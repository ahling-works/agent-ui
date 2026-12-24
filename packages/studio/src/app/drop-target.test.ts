import { describe, expect, it } from 'vitest';
import { findDropTarget, type DropZone, type Rect } from './drop-target.js';

const rect = (left: number, top: number, width: number, height: number): Rect => ({ left, top, right: left + width, bottom: top + height });
const ROW: DropZone = { id: 'row', depth: 1, rect: rect(0, 60, 400, 100), children: [{ id: 'left', rect: rect(10, 70, 180, 80) }, { id: 'right', rect: rect(210, 70, 180, 80) }] };
const ROOT: DropZone = { id: 'root', depth: 0, rect: rect(0, 0, 400, 300), children: [{ id: 'title', rect: rect(0, 0, 400, 50) }, { id: 'row', rect: ROW.rect }] };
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

  it('fills an empty container, and falls back to the top element outside every box', () => {
    const empty: DropZone = { id: 'card', depth: 1, rect: rect(0, 60, 400, 100), children: [] };
    expect(at(200, 100, [ROOT, empty])).toMatchObject({ parentId: 'card', index: 0, shape: 'box' });
    expect(at(900, 900)?.parentId).toBe('root');
  });
});

import { describe, expect, it } from 'vitest';
import { computeCardPosition } from '../../src/content/overlay/tooltip.ts';

/**
 * Task 4.5 — pure anchor math (below by default, flip above on overflow,
 * 8px clamp on both axes; UX §4.4). DOM rendering is browser-verified via
 * the CDP card probe.
 */
const VIEW = { width: 1280, height: 800 };
const CARD = { width: 320, height: 140 };

describe('computeCardPosition', () => {
  it('places the card below the anchor with an 8px gap', () => {
    const r = computeCardPosition({ left: 100, top: 100, right: 140, bottom: 120 }, CARD, VIEW);
    expect(r.flipped).toBe(false);
    expect(r.top).toBe(128);
    expect(r.left).toBe(100);
  });

  it('flips above when the card would overflow the viewport bottom', () => {
    const r = computeCardPosition({ left: 100, top: 700, right: 140, bottom: 780 }, CARD, VIEW);
    expect(r.flipped).toBe(true);
    expect(r.top).toBe(700 - 8 - 140);
    expect(r.top).toBeGreaterThanOrEqual(8);
  });

  it('clamps horizontally inside the 8px margins', () => {
    const r = computeCardPosition({ left: 1270, top: 100, right: 1290, bottom: 120 }, CARD, VIEW);
    expect(r.left).toBe(1280 - 320 - 8);
    const r2 = computeCardPosition({ left: 2, top: 100, right: 20, bottom: 120 }, CARD, VIEW);
    expect(r2.left).toBe(8);
  });

  it('clamps vertically for tiny viewports (card taller than viewport → top margin wins)', () => {
    const r = computeCardPosition({ left: 10, top: 10, right: 30, bottom: 30 }, CARD, {
      width: 400,
      height: 100,
    });
    expect(r.top).toBe(8); // degenerate: card cannot fit; clamp to the margin
  });

  it('caps width to the viewport and clamps even for far-right anchors', () => {
    const r = computeCardPosition({ left: 5000, top: 100, right: 5100, bottom: 120 }, CARD, VIEW);
    expect(r.left + 320).toBeLessThanOrEqual(VIEW.width);
  });
});

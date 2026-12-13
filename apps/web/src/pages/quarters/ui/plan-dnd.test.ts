import { expect, test } from '@rstest/core';
import { acceptingZone, planMove, type PlanDrag } from './plan-dnd';

const fromCatalog: PlanDrag = { metricId: 'm1', from: 'catalog' };
const fromPlan: PlanDrag = { metricId: 'm1', from: 'plan' };

test('a catalog card dropped on the canvas is added, a plan card dropped on the catalog is removed', () => {
  expect(planMove(fromCatalog, 'canvas')).toBe('add');
  expect(planMove(fromPlan, 'catalog')).toBe('remove');
});

test('a card dropped on the zone it came from, or on nothing, changes nothing', () => {
  expect(planMove(fromCatalog, 'catalog')).toBeNull();
  expect(planMove(fromPlan, 'canvas')).toBeNull();
  expect(planMove(fromCatalog, undefined)).toBeNull();
  expect(planMove(undefined, 'canvas')).toBeNull();
});

test('the zone that lights up is the one that would take the card', () => {
  expect(acceptingZone(fromCatalog)).toBe('canvas');
  expect(acceptingZone(fromPlan)).toBe('catalog');
  expect(acceptingZone(undefined)).toBeNull();
});

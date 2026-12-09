import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('Dispatch Radar compact route previews use lazy MatMove MapLibre, not Mapbox Static Maps', async () => {
  const dispatch = await readFile(new URL('../src/pages/DispatchRadarPage.tsx', import.meta.url), 'utf8');
  assert.match(dispatch, /lazy\(\(\) => import\(['"]@\/components\/MatMoveMap['"]\)\)/);
  assert.match(dispatch, /new IntersectionObserver/);
  assert.match(dispatch, /dispatch-mini-route/);
  assert.match(dispatch, /dispatch-mini-pins/);
  assert.match(dispatch, /fitBounds/);
  assert.match(dispatch, /© OpenStreetMap/);
  assert.doesNotMatch(dispatch, /api\.mapbox\.com\/styles\/v1\/mapbox\/streets-v12\/static/);
  assert.doesNotMatch(dispatch, /VITE_MAPBOX_TOKEN/);
});

test('shared MatMove map supports small previews without hiding map attribution', async () => {
  const renderer = await readFile(new URL('../src/components/MatMoveMap.tsx', import.meta.url), 'utf8');
  assert.match(renderer, /minHeight\?: number/);
  assert.match(renderer, /attributionCompact\?: boolean/);
  assert.match(renderer, /new maplibregl\.AttributionControl\(\{ compact: attributionCompact \}\)/);
  assert.match(renderer, /style=\{\{ minHeight \}\}/);
});

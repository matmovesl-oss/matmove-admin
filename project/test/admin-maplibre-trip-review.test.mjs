import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

test('Admin trip review uses the shared MatMove MapLibre renderer for visible trip maps', async () => {
  const [review, renderer, style, css] = await Promise.all([
    readFile(new URL('../src/components/AdminTripReview.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/MatMoveMap.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/lib/matmoveMapStyle.ts', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/MatMoveMap.css', import.meta.url), 'utf8'),
  ]);
  assert.match(review, /import\(['"]@\/components\/MatMoveMap['"]\)/);
  assert.match(review, /MapComponent \? <MapComponent/);
  assert.match(review, /new maplibre\.Marker/);
  assert.match(review, /mm-admin-trip-route/);
  assert.doesNotMatch(review, /new gm\.Map/);
  assert.doesNotMatch(review, /new gm\.Marker/);
  assert.doesNotMatch(review, /new gm\.Polyline/);
  assert.match(renderer, /createMatMoveMapStyle/);
  assert.match(renderer, /onMapError/);
  assert.match(style, /Map data &copy;/);
  assert.match(style, /MatMove Light City Map/);
  assert.match(css, /\.mm-maplibre \.maplibregl-ctrl-attrib/);
});

test('Admin trip map retains the existing trip-access and fresh-GPS guards', async () => {
  const review = await readFile(new URL('../src/components/AdminTripReview.tsx', import.meta.url), 'utf8');
  assert.match(review, /canAccess\(access,'dispatch'\)/);
  assert.match(review, /access\?\.id===userId/);
  assert.match(review, /receivedAt\).*45000/);
  assert.match(review, /observedAt\).*60000/);
  assert.match(review, /matmove_admin_cancel_booking/);
  assert.match(review, /matmove_admin_request_cash_return/);
  assert.match(review, /matmove_admin_flag_unpaid_ride/);
});

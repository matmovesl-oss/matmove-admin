import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

test('Events Hub defaults new events to internal-only and offers explicit homepage publication', async () => {
  const page = await readFile(new URL('../src/pages/AdminEventsPage.tsx', import.meta.url), 'utf8');
  assert.match(page, /useState\(false\);/);
  assert.match(page, /Publish this event on the customer homepage/);
  assert.match(page, /p_publish: publishToHomepage/);
  assert.match(page, /matmove_admin_event_homepage/);
  assert.match(page, /Admin only: Internal event/);
});

test('Past event status retains the event record and does not auto-delete it', async () => {
  const page = await readFile(new URL('../src/pages/AdminEventsPage.tsx', import.meta.url), 'utf8');
  assert.match(page, /Past Event \(Keep record\)/);
  assert.match(page, /retained in Admin records/);
  assert.doesNotMatch(page, /If marked as PAST, auto-delete it entirely/);
  assert.doesNotMatch(page, /Event was marked as Past and has been deleted automatically/);
});

test('deleting an event first unpublishes its linked homepage promotion', async () => {
  const page = await readFile(new URL('../src/pages/AdminEventsPage.tsx', import.meta.url), 'utf8');
  assert.match(page, /p_event_id: evt\.id, p_publish: false/);
  assert.ok(page.indexOf('p_event_id: evt.id, p_publish: false') < page.indexOf("from('platform_events').delete()"));
});

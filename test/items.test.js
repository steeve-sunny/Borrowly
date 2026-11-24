const test = require('node:test');
const assert = require('node:assert/strict');
const { createItemHandlers } = require('../src/services/itemService');

function responseRecorder() {
  return {
    statusCode: null,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; }
  };
}

const sampleItem = {
  name: 'Graphing calculator',
  category: 'Electronics',
  description: 'TI-84 for coursework',
  owner_id: 7
};

test('creates a valid item and returns 201', async () => {
  const created = { id: 12, ...sampleItem, is_available: true };
  let queryArgs;
  const handlers = createItemHandlers({
    async query(...args) { queryArgs = args; return { rows: [created] }; }
  });
  const res = responseRecorder();

  await handlers.create({ body: sampleItem }, res);

  assert.equal(res.statusCode, 201);
  assert.deepEqual(res.body, created);
  assert.deepEqual(queryArgs[1], ['Graphing calculator', 'Electronics', 'TI-84 for coursework', 7]);
});

test('rejects a submission with missing required fields', async () => {
  let queried = false;
  const handlers = createItemHandlers({ async query() { queried = true; } });
  const res = responseRecorder();

  await handlers.create({ body: { name: '   ', owner_id: 'bad' } }, res);

  assert.equal(res.statusCode, 400);
  assert.equal(queried, false);
  assert.equal(res.body.error, 'Invalid item');
});

test('lists items and passes search/category/availability filters to PostgreSQL', async () => {
  let queryArgs;
  const rows = [{ id: 3, ...sampleItem, is_available: true }];
  const handlers = createItemHandlers({ async query(...args) { queryArgs = args; return { rows }; } });
  const res = responseRecorder();

  await handlers.list({ query: { q: 'calculator', category: 'Electronics', available: 'true' } }, res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, rows);
  assert.match(queryArgs[0], /name ILIKE \$1 OR description ILIKE \$1/);
  assert.deepEqual(queryArgs[1], ['%calculator%', 'Electronics', true]);
});

test('returns an item by id, or 404 when no row exists', async (t) => {
  const rows = [{ id: 12, ...sampleItem, is_available: true }];
  const handlers = createItemHandlers({ async query() { return { rows }; } });
  const found = responseRecorder();
  await handlers.getById({ params: { id: '12' } }, found);
  assert.equal(found.statusCode, 200);
  assert.deepEqual(found.body, rows[0]);

  const missingHandlers = createItemHandlers({ async query() { return { rows: [] }; } });
  const missing = responseRecorder();
  await missingHandlers.getById({ params: { id: '999' } }, missing);
  assert.equal(missing.statusCode, 404);
  assert.deepEqual(missing.body, { error: 'Item not found' });
});

test('rejects malformed item ids', async () => {
  let queried = false;
  const handlers = createItemHandlers({ async query() { queried = true; } });
  const res = responseRecorder();

  await handlers.getById({ params: { id: '0' } }, res);

  assert.equal(res.statusCode, 400);
  assert.equal(queried, false);
});

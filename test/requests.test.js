const test = require('node:test');
const assert = require('node:assert/strict');
const { createLoanHandlers } = require('../src/services/loanService');
const { responseRecorder, fakeDb } = require('./helpers');

const USER = 'FROM users WHERE id';
const ITEM = 'FROM items WHERE id';
const DUP = 'SELECT 1 FROM borrow_requests';
const INSERT_REQ = 'INSERT INTO borrow_requests';
const LOCK_REQ = 'FOR UPDATE OF r, i';

const pendingRow = { id: 5, item_id: 1, borrower_id: 2, status: 'pending', owner_id: 1, is_available: true };

// Rules for a request that should succeed; individual tests override pieces of it.
function requestRules(overrides = {}) {
  return [
    [USER, overrides.user ?? { rows: [{ '?column?': 1 }] }],
    [ITEM, overrides.item ?? { rows: [{ id: 1, owner_id: 1, is_available: true }] }],
    [DUP, overrides.dup ?? { rows: [] }],
    [INSERT_REQ, { rows: [{ id: 5, item_id: 1, borrower_id: 2, status: 'pending' }] }]
  ];
}

async function postRequest(rules, body, params = { id: '1' }) {
  const db = fakeDb(rules);
  const res = responseRecorder();
  await createLoanHandlers(db).createRequest({ body, params }, res);
  return { res, db };
}

// ---------- POST /items/:id/requests ----------

test('creates a pending request for an available item and returns 201', async () => {
  const { res, db } = await postRequest(requestRules(), { user_id: 2 });
  assert.equal(res.statusCode, 201);
  assert.equal(res.body.status, 'pending');
  const insert = db.calls.find((c) => c.sql.includes(INSERT_REQ));
  assert.deepEqual(insert.params, [1, 2]);
});

test('rejects a missing or invalid user_id', async () => {
  const { res, db } = await postRequest(requestRules(), { user_id: 'abc' });
  assert.equal(res.statusCode, 400);
  assert.equal(db.calls.length, 0);
});

test('rejects a malformed item id', async () => {
  const { res } = await postRequest(requestRules(), { user_id: 2 }, { id: '0' });
  assert.equal(res.statusCode, 400);
});

test('404 when the item does not exist', async () => {
  const { res, db } = await postRequest(requestRules({ item: { rows: [] } }), { user_id: 2 });
  assert.equal(res.statusCode, 404);
  assert.deepEqual(res.body, { error: 'Item not found' });
  assert.equal(db.ran(INSERT_REQ), false);
});

test('404 when the user does not exist', async () => {
  const { res } = await postRequest(requestRules({ user: { rows: [] } }), { user_id: 99 });
  assert.equal(res.statusCode, 404);
});

test('403 when borrowing your own item', async () => {
  const { res, db } = await postRequest(requestRules(), { user_id: 1 });
  assert.equal(res.statusCode, 403);
  assert.equal(db.ran(INSERT_REQ), false);
});

test('409 when the item is not available', async () => {
  const item = { rows: [{ id: 1, owner_id: 1, is_available: false }] };
  const { res, db } = await postRequest(requestRules({ item }), { user_id: 2 });
  assert.equal(res.statusCode, 409);
  assert.equal(db.ran(INSERT_REQ), false);
});

test('409 for a duplicate pending request from the same user', async () => {
  const { res, db } = await postRequest(requestRules({ dup: { rows: [{}] } }), { user_id: 2 });
  assert.equal(res.statusCode, 409);
  assert.equal(db.ran(INSERT_REQ), false);
});

test('500 with a plain message when the database fails', async () => {
  const rules = requestRules({ item: () => { throw new Error('db down'); } });
  const { res } = await postRequest(rules, { user_id: 2 });
  assert.equal(res.statusCode, 500);
  assert.deepEqual(res.body, { error: 'Could not create request' });
});

// ---------- GET /requests ----------

test('lists sent requests by borrower, and received requests by item owner', async () => {
  const rows = [{ id: 5, item_name: 'Drill', status: 'pending' }];
  for (const [box, column] of [['sent', 'r.borrower_id = $1'], ['received', 'i.owner_id = $1']]) {
    const db = fakeDb([['ORDER BY r.created_at', { rows }]]);
    const res = responseRecorder();
    await createLoanHandlers(db).listRequests({ query: { user_id: '3', box } }, res);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, rows);
    assert.ok(db.calls[0].sql.includes(column));
    assert.deepEqual(db.calls[0].params, [3]);
  }
});

test('rejects an unknown box value', async () => {
  const db = fakeDb([]);
  const res = responseRecorder();
  await createLoanHandlers(db).listRequests({ query: { user_id: '3', box: 'all' } }, res);
  assert.equal(res.statusCode, 400);
});

// ---------- approve / reject ----------

function decisionRules(row, extra = []) {
  return [
    [LOCK_REQ, { rows: row ? [row] : [] }],
    ["SET status = 'approved'", { rows: [{ ...row, status: 'approved' }] }],
    ["SET status = 'rejected'", { rows: [{ ...row, status: 'rejected' }] }],
    ['INSERT INTO loans', { rows: [{ id: 9, item_id: 1, borrower_id: 2, returned_at: null }] }],
    ['UPDATE items SET is_available = FALSE', { rows: [] }],
    ...extra
  ];
}

async function decide(action, rules, body, id = '5') {
  const db = fakeDb(rules);
  const res = responseRecorder();
  const handlers = createLoanHandlers(db);
  await handlers[action]({ body, params: { id } }, res);
  return { res, db };
}

test('owner approves: request approved, loan created, item marked unavailable, committed', async () => {
  const { res, db } = await decide('approveRequest', decisionRules(pendingRow), { user_id: 1 });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.request.status, 'approved');
  assert.equal(res.body.loan.id, 9);
  assert.ok(db.ran('UPDATE items SET is_available = FALSE'));
  assert.equal(db.calls.at(0).sql, 'BEGIN');
  assert.equal(db.calls.at(-1).sql, 'COMMIT');
});

test('approve passes a custom due_date to the loan', async () => {
  const { res, db } = await decide('approveRequest', decisionRules(pendingRow), { user_id: 1, due_date: '2099-01-31' });
  assert.equal(res.statusCode, 200);
  const insert = db.calls.find((c) => c.sql.includes('INSERT INTO loans'));
  assert.deepEqual(insert.params, [5, 1, 2, '2099-01-31']);
});

test('approve without due_date lets the database use the default', async () => {
  const { db } = await decide('approveRequest', decisionRules(pendingRow), { user_id: 1 });
  const insert = db.calls.find((c) => c.sql.includes('INSERT INTO loans'));
  assert.equal(insert.params[3], null);
});

test('400 for a past or malformed due_date, nothing is queried', async () => {
  for (const due_date of ['2000-01-01', 'tomorrow', 12345]) {
    const { res, db } = await decide('approveRequest', decisionRules(pendingRow), { user_id: 1, due_date });
    assert.equal(res.statusCode, 400, `due_date ${due_date}`);
    assert.equal(db.calls.length, 0);
  }
});

test('owner rejects: no loan is created and the item stays available', async () => {
  const { res, db } = await decide('rejectRequest', decisionRules(pendingRow), { user_id: 1 });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.request.status, 'rejected');
  assert.equal(res.body.loan, null);
  assert.equal(db.ran('INSERT INTO loans'), false);
  assert.equal(db.ran('UPDATE items'), false);
});

test('403 when someone other than the owner approves or rejects', async () => {
  for (const [action, user_id] of [['approveRequest', 2], ['rejectRequest', 3]]) {
    const { res, db } = await decide(action, decisionRules(pendingRow), { user_id });
    assert.equal(res.statusCode, 403);
    assert.equal(db.ran('INSERT INTO loans'), false);
    assert.equal(db.calls.at(-1).sql, 'ROLLBACK');
  }
});

test('404 when the request does not exist', async () => {
  const { res } = await decide('approveRequest', decisionRules(null), { user_id: 1 });
  assert.equal(res.statusCode, 404);
});

test('409 when the request was already decided', async () => {
  const row = { ...pendingRow, status: 'rejected' };
  const { res } = await decide('approveRequest', decisionRules(row), { user_id: 1 });
  assert.equal(res.statusCode, 409);
  assert.deepEqual(res.body, { error: 'Request is already rejected' });
});

test('409 when approving a request for an item that is already on loan', async () => {
  const row = { ...pendingRow, is_available: false };
  const { res, db } = await decide('approveRequest', decisionRules(row), { user_id: 1 });
  assert.equal(res.statusCode, 409);
  assert.equal(db.ran('INSERT INTO loans'), false);
});

test('409 and rollback when the database blocks a second active loan', async () => {
  const clash = Object.assign(new Error('duplicate key'), { code: '23505' });
  const rules = decisionRules(pendingRow, []);
  rules.unshift(['INSERT INTO loans', () => { throw clash; }]);
  const { res, db } = await decide('approveRequest', rules, { user_id: 1 });
  assert.equal(res.statusCode, 409);
  assert.equal(db.calls.at(-1).sql, 'ROLLBACK');
});

test('400 for a malformed request id', async () => {
  const { res } = await decide('approveRequest', decisionRules(pendingRow), { user_id: 1 }, 'abc');
  assert.equal(res.statusCode, 400);
});

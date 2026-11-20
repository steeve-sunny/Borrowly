const test = require('node:test');
const assert = require('node:assert/strict');
const { createLoanHandlers } = require('../src/services/loanService');
const { responseRecorder, fakeDb } = require('./helpers');

const LOCK_LOAN = 'FOR UPDATE OF l, i';
const REQUEST_SQL = 'SET return_requested_at = NOW()';
const CONFIRM_SQL = 'SET return_requested_at = COALESCE(return_requested_at, NOW())';

// Loan 9: Owen (user 1) lent item 1 to Bella (user 2).
const activeLoan = { id: 9, item_id: 1, borrower_id: 2, owner_id: 1, return_requested_at: null, returned_at: null };
const pendingLoan = { ...activeLoan, return_requested_at: '2026-11-13T10:00:00Z' };

function returnRules(row) {
  return [
    [LOCK_LOAN, { rows: row ? [row] : [] }],
    [REQUEST_SQL, { rows: [{ ...row, return_requested_at: '2026-11-13T11:00:00Z' }] }],
    [CONFIRM_SQL, { rows: [{ ...row, return_requested_at: '2026-11-13T11:00:00Z', returned_at: '2026-11-13T12:00:00Z' }] }],
    ['UPDATE items SET is_available = TRUE', { rows: [] }]
  ];
}

async function call(action, row, user_id, id = '9') {
  const db = fakeDb(returnRules(row));
  const res = responseRecorder();
  await createLoanHandlers(db)[action]({ body: { user_id }, params: { id } }, res);
  return { res, db };
}

// ---------- GET /loans ----------

test('lists loans for the user as borrower or owner', async () => {
  const rows = [{ id: 9, item_name: 'Drill', overdue: false }];
  const db = fakeDb([['FROM loans l', { rows }]]);
  const res = responseRecorder();
  await createLoanHandlers(db).listLoans({ query: { user_id: '2' } }, res);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, rows);
  assert.deepEqual(db.calls[0].params, [2, false]);
  assert.match(db.calls[0].sql, /l\.borrower_id = \$1 OR i\.owner_id = \$1/);
});

test('loans include return_requested_at so the app can show a pending confirmation', async () => {
  const db = fakeDb([['FROM loans l', { rows: [] }]]);
  const res = responseRecorder();
  await createLoanHandlers(db).listLoans({ query: { user_id: '2' } }, res);
  assert.match(db.calls[0].sql, /l\.return_requested_at/);
});

test('active=true asks for active loans only', async () => {
  const db = fakeDb([['FROM loans l', { rows: [] }]]);
  const res = responseRecorder();
  await createLoanHandlers(db).listLoans({ query: { user_id: '2', active: 'true' } }, res);
  assert.deepEqual(db.calls[0].params, [2, true]);
});

test('listing loans needs a valid user_id', async () => {
  const db = fakeDb([]);
  const res = responseRecorder();
  await createLoanHandlers(db).listLoans({ query: {} }, res);
  assert.equal(res.statusCode, 400);
  assert.equal(db.calls.length, 0);
});

test('500 with a plain message when listing loans fails', async () => {
  const db = fakeDb([['FROM loans l', () => { throw new Error('db down'); }]]);
  const res = responseRecorder();
  await createLoanHandlers(db).listLoans({ query: { user_id: '2' } }, res);
  assert.equal(res.statusCode, 500);
  assert.deepEqual(res.body, { error: 'Could not list loans' });
});

// ---------- PATCH /loans/:id/return (step 1: borrower reports the return) ----------

test('borrower reports a return: loan is marked but the item stays unavailable', async () => {
  const { res, db } = await call('requestReturn', activeLoan, 2);
  assert.equal(res.statusCode, 200);
  assert.notEqual(res.body.return_requested_at, null);
  assert.equal(res.body.returned_at, null);
  assert.equal(db.ran('UPDATE items'), false);
  assert.equal(db.calls.at(-1).sql, 'COMMIT');
});

test('403 when the owner or a stranger tries to report a return', async () => {
  for (const user_id of [1, 3]) {
    const { res, db } = await call('requestReturn', activeLoan, user_id);
    assert.equal(res.statusCode, 403);
    assert.equal(db.ran('UPDATE loans'), false);
    assert.equal(db.calls.at(-1).sql, 'ROLLBACK');
  }
});

test('409 when the return was already reported', async () => {
  const { res, db } = await call('requestReturn', pendingLoan, 2);
  assert.equal(res.statusCode, 409);
  assert.equal(db.ran('UPDATE loans'), false);
});

test('409 when the loan is already returned (report)', async () => {
  const { res } = await call('requestReturn', { ...pendingLoan, returned_at: '2026-11-13T12:00:00Z' }, 2);
  assert.equal(res.statusCode, 409);
});

test('404 when the loan does not exist (report)', async () => {
  const { res } = await call('requestReturn', null, 2);
  assert.equal(res.statusCode, 404);
  assert.deepEqual(res.body, { error: 'Loan not found' });
});

test('400 for a malformed loan id (report)', async () => {
  const { res } = await call('requestReturn', activeLoan, 2, 'abc');
  assert.equal(res.statusCode, 400);
});

// ---------- PATCH /loans/:id/confirm-return (step 2: owner confirms) ----------

test('owner confirms a reported return: loan closed and item available again', async () => {
  const { res, db } = await call('confirmReturn', pendingLoan, 1);
  assert.equal(res.statusCode, 200);
  assert.notEqual(res.body.returned_at, null);
  assert.ok(db.ran('UPDATE items SET is_available = TRUE'));
  assert.equal(db.calls.at(-1).sql, 'COMMIT');
});

test('owner can close a loan even if the borrower never reported the return', async () => {
  const { res, db } = await call('confirmReturn', activeLoan, 1);
  assert.equal(res.statusCode, 200);
  assert.ok(db.ran('COALESCE(return_requested_at, NOW())'));
  assert.ok(db.ran('UPDATE items SET is_available = TRUE'));
});

test('403 when the borrower or a stranger tries to confirm', async () => {
  for (const user_id of [2, 3]) {
    const { res, db } = await call('confirmReturn', pendingLoan, user_id);
    assert.equal(res.statusCode, 403);
    assert.equal(db.ran('UPDATE loans'), false);
    assert.equal(db.ran('UPDATE items'), false);
    assert.equal(db.calls.at(-1).sql, 'ROLLBACK');
  }
});

test('409 when the loan is already returned (confirm)', async () => {
  const { res, db } = await call('confirmReturn', { ...pendingLoan, returned_at: '2026-11-13T12:00:00Z' }, 1);
  assert.equal(res.statusCode, 409);
  assert.equal(db.ran('UPDATE items'), false);
});

test('404 when the loan does not exist (confirm)', async () => {
  const { res } = await call('confirmReturn', null, 1);
  assert.equal(res.statusCode, 404);
});

test('400 for a malformed loan id (confirm)', async () => {
  const { res } = await call('confirmReturn', pendingLoan, 1, '0');
  assert.equal(res.statusCode, 400);
});

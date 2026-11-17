const test = require('node:test');
const assert = require('node:assert/strict');
const { createLoanHandlers } = require('../src/services/loanService');
const { responseRecorder, fakeDb } = require('./helpers');

const LOCK_LOAN = 'FOR UPDATE OF l, i';
const activeLoan = { id: 9, item_id: 1, borrower_id: 2, owner_id: 1, returned_at: null };

function returnRules(row) {
  return [
    [LOCK_LOAN, { rows: row ? [row] : [] }],
    ['UPDATE loans SET returned_at', { rows: [{ ...row, returned_at: '2026-11-13T12:00:00Z' }] }],
    ['UPDATE items SET is_available = TRUE', { rows: [] }]
  ];
}

async function giveBack(row, user_id, id = '9') {
  const db = fakeDb(returnRules(row));
  const res = responseRecorder();
  await createLoanHandlers(db).returnLoan({ body: { user_id }, params: { id } }, res);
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

// ---------- PATCH /loans/:id/return ----------

test('borrower returns: loan closed, item available again, committed', async () => {
  const { res, db } = await giveBack(activeLoan, 2);
  assert.equal(res.statusCode, 200);
  assert.notEqual(res.body.returned_at, null);
  assert.ok(db.ran('UPDATE items SET is_available = TRUE'));
  assert.equal(db.calls.at(-1).sql, 'COMMIT');
});

test('the owner can also record the return', async () => {
  const { res } = await giveBack(activeLoan, 1);
  assert.equal(res.statusCode, 200);
});

test('403 for a user who is neither borrower nor owner', async () => {
  const { res, db } = await giveBack(activeLoan, 3);
  assert.equal(res.statusCode, 403);
  assert.equal(db.ran('UPDATE loans'), false);
  assert.equal(db.calls.at(-1).sql, 'ROLLBACK');
});

test('404 when the loan does not exist', async () => {
  const { res } = await giveBack(null, 2);
  assert.equal(res.statusCode, 404);
  assert.deepEqual(res.body, { error: 'Loan not found' });
});

test('409 when the loan was already returned', async () => {
  const { res, db } = await giveBack({ ...activeLoan, returned_at: '2026-11-10T10:00:00Z' }, 2);
  assert.equal(res.statusCode, 409);
  assert.equal(db.ran('UPDATE items'), false);
});

test('400 for a malformed loan id', async () => {
  const { res } = await giveBack(activeLoan, 2, 'abc');
  assert.equal(res.statusCode, 400);
});

// Business rules for the borrowing workflow:
//   request (pending) -> owner approves -> loan (active) -> returned
//                     -> owner rejects
// Same style as itemService.js: createLoanHandlers(db) returns (req, res) handlers,
// where db is anything with query(sql, params) and connect() (a pg Pool).

class AppError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Columns returned for a loan row. due_date is text so the day can't shift with time zones.
const LOAN_COLUMNS = 'id, request_id, item_id, borrower_id, started_at, due_date::text AS due_date, return_requested_at, returned_at';

function validId(value) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function requireId(value, label) {
  const id = validId(value);
  if (id === null) throw new AppError(400, `${label} must be a positive integer`);
  return id;
}

// There is no login, so (like owner_id when creating an item) the caller
// sends user_id: in the JSON body, or in the URL (?user_id=2) for GET requests.
function getUserId(req) {
  return requireId(req.body?.user_id ?? req.query?.user_id, 'user_id');
}

function validateDueDate(dueDate) {
  if (dueDate === undefined || dueDate === null) return null; // DB default: +7 days
  const ok = typeof dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dueDate)
    && !Number.isNaN(Date.parse(dueDate));
  if (!ok) throw new AppError(400, 'due_date must be a date like 2026-12-01');
  if (dueDate <= new Date().toISOString().slice(0, 10)) {
    throw new AppError(400, 'due_date must be in the future');
  }
  return dueDate;
}

function createLoanHandlers(db) {
  // Runs fn(client) inside a transaction and rolls back on any error.
  async function withTransaction(fn) {
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  // Sends the result, or the right error status for an AppError.
  async function respond(res, status, fallbackMessage, fn) {
    try {
      return res.status(status).json(await fn());
    } catch (err) {
      if (err instanceof AppError) return res.status(err.status).json({ error: err.message });
      console.error(fallbackMessage, err); // so a 500 can be debugged in the logs
      return res.status(500).json({ error: fallbackMessage });
    }
  }

  // ---------- requests ----------

  // POST /items/:id/requests   body: { user_id }
  function createRequest(req, res) {
    return respond(res, 201, 'Could not create request', async () => {
      const userId = getUserId(req);
      const itemId = requireId(req.params?.id, 'Item id');

      const user = await db.query('SELECT 1 FROM users WHERE id = $1', [userId]);
      if (user.rows.length === 0) throw new AppError(404, 'User not found');

      const item = await db.query(
        'SELECT id, owner_id, is_available FROM items WHERE id = $1',
        [itemId]
      );
      if (item.rows.length === 0) throw new AppError(404, 'Item not found');
      const { owner_id, is_available } = item.rows[0];

      if (owner_id === userId) throw new AppError(403, 'You cannot borrow your own item');
      if (!is_available) throw new AppError(409, 'Item is not available');

      const dup = await db.query(
        `SELECT 1 FROM borrow_requests
          WHERE item_id = $1 AND borrower_id = $2 AND status = 'pending'`,
        [itemId, userId]
      );
      if (dup.rows.length > 0) {
        throw new AppError(409, 'You already have a pending request for this item');
      }

      const created = await db.query(
        `INSERT INTO borrow_requests (item_id, borrower_id)
         VALUES ($1, $2) RETURNING id, item_id, borrower_id, status, created_at`,
        [itemId, userId]
      );
      return created.rows[0];
    });
  }

  // GET /requests?user_id=2&box=sent|received
  function listRequests(req, res) {
    return respond(res, 200, 'Could not list requests', async () => {
      const userId = getUserId(req);
      const box = req.query?.box || 'sent';
      if (box !== 'sent' && box !== 'received') {
        throw new AppError(400, "box must be 'sent' or 'received'");
      }
      const where = box === 'sent' ? 'r.borrower_id = $1' : 'i.owner_id = $1';
      const result = await db.query(
        `SELECT r.id, r.item_id, i.name AS item_name, i.owner_id,
                r.borrower_id, u.name AS borrower_name, r.status, r.created_at
           FROM borrow_requests r
           JOIN items i ON i.id = r.item_id
           JOIN users u ON u.id = r.borrower_id
          WHERE ${where}
          ORDER BY r.created_at DESC, r.id DESC`,
        [userId]
      );
      return result.rows;
    });
  }

  // Only the item's owner may decide. decision = 'approve' | 'reject'
  async function decide(req, decision) {
    const userId = getUserId(req);
    const requestId = requireId(req.params?.id, 'Request id');
    const dueDate = decision === 'approve' ? validateDueDate(req.body?.due_date) : null;

    return withTransaction(async (client) => {
      // lock the request and its item so two decisions can't race
      const found = await client.query(
        `SELECT r.id, r.item_id, r.borrower_id, r.status, i.owner_id, i.is_available
           FROM borrow_requests r
           JOIN items i ON i.id = r.item_id
          WHERE r.id = $1
            FOR UPDATE OF r, i`,
        [requestId]
      );
      if (found.rows.length === 0) throw new AppError(404, 'Request not found');
      const r = found.rows[0];

      if (r.owner_id !== userId) {
        throw new AppError(403, 'Only the item owner can approve or reject requests');
      }
      if (r.status !== 'pending') {
        throw new AppError(409, `Request is already ${r.status}`);
      }

      if (decision === 'reject') {
        const rejected = await client.query(
          `UPDATE borrow_requests SET status = 'rejected' WHERE id = $1 RETURNING *`,
          [requestId]
        );
        return { request: rejected.rows[0], loan: null };
      }

      if (!r.is_available) throw new AppError(409, 'Item is already on loan');

      const approved = await client.query(
        `UPDATE borrow_requests SET status = 'approved' WHERE id = $1 RETURNING *`,
        [requestId]
      );
      let loan;
      try {
        const loanRes = await client.query(
          `INSERT INTO loans (request_id, item_id, borrower_id, due_date)
           VALUES ($1, $2, $3, COALESCE($4::date, CURRENT_DATE + 7))
           RETURNING ${LOAN_COLUMNS}`,
          [requestId, r.item_id, r.borrower_id, dueDate]
        );
        loan = loanRes.rows[0];
      } catch (err) {
        // unique index one_active_loan_per_item
        if (err.code === '23505') throw new AppError(409, 'Item is already on loan');
        throw err;
      }
      await client.query('UPDATE items SET is_available = FALSE WHERE id = $1', [r.item_id]);
      return { request: approved.rows[0], loan };
    });
  }

  // PATCH /requests/:id/approve   body: { user_id, due_date? }
  function approveRequest(req, res) {
    return respond(res, 200, 'Could not approve request', () => decide(req, 'approve'));
  }

  // PATCH /requests/:id/reject    body: { user_id }
  function rejectRequest(req, res) {
    return respond(res, 200, 'Could not reject request', () => decide(req, 'reject'));
  }

  // ---------- loans ----------

  // GET /loans?user_id=2[&active=true]  - loans where I am the borrower or the owner
  function listLoans(req, res) {
    return respond(res, 200, 'Could not list loans', async () => {
      const userId = getUserId(req);
      const activeOnly = req.query?.active === 'true';
      const result = await db.query(
        `SELECT l.id, l.item_id, i.name AS item_name, i.owner_id,
                l.borrower_id, l.started_at, l.due_date::text AS due_date, l.return_requested_at, l.returned_at,
                (l.returned_at IS NULL AND l.due_date < CURRENT_DATE) AS overdue
           FROM loans l
           JOIN items i ON i.id = l.item_id
          WHERE (l.borrower_id = $1 OR i.owner_id = $1)
            AND ($2::boolean IS NOT TRUE OR l.returned_at IS NULL)
          ORDER BY l.started_at DESC, l.id DESC`,
        [userId, activeOnly]
      );
      return result.rows;
    });
  }

  // Returning an item takes two steps:
  //   1. the borrower reports it (return_requested_at) - the loan stays active
  //   2. the owner confirms they got it back (returned_at) - the item is free again

  // Locks the loan and its item, and checks the loan exists and is still active.
  async function lockActiveLoan(client, loanId) {
    const found = await client.query(
      `SELECT l.id, l.item_id, l.borrower_id, l.return_requested_at, l.returned_at, i.owner_id
         FROM loans l
         JOIN items i ON i.id = l.item_id
        WHERE l.id = $1
          FOR UPDATE OF l, i`,
      [loanId]
    );
    if (found.rows.length === 0) throw new AppError(404, 'Loan not found');
    const loan = found.rows[0];
    if (loan.returned_at !== null) throw new AppError(409, 'Loan is already returned');
    return loan;
  }

  // PATCH /loans/:id/return   body: { user_id } - borrower only: "I handed it back"
  function requestReturn(req, res) {
    return respond(res, 200, 'Could not report return', async () => {
      const userId = getUserId(req);
      const loanId = requireId(req.params?.id, 'Loan id');

      return withTransaction(async (client) => {
        const loan = await lockActiveLoan(client, loanId);
        if (userId !== loan.borrower_id) {
          throw new AppError(403, 'Only the borrower can report a return');
        }
        if (loan.return_requested_at !== null) {
          throw new AppError(409, 'Return was already reported, waiting for the owner');
        }
        const updated = await client.query(
          `UPDATE loans SET return_requested_at = NOW() WHERE id = $1
           RETURNING ${LOAN_COLUMNS}`,
          [loanId]
        );
        return updated.rows[0]; // the item stays unavailable until the owner confirms
      });
    });
  }

  // PATCH /loans/:id/confirm-return   body: { user_id } - owner only: "I got it back"
  function confirmReturn(req, res) {
    return respond(res, 200, 'Could not confirm return', async () => {
      const userId = getUserId(req);
      const loanId = requireId(req.params?.id, 'Loan id');

      return withTransaction(async (client) => {
        const loan = await lockActiveLoan(client, loanId);
        if (userId !== loan.owner_id) {
          throw new AppError(403, 'Only the item owner can confirm a return');
        }
        // If the borrower never reported it, the owner can still close the loan;
        // COALESCE fills return_requested_at because the schema requires it.
        const updated = await client.query(
          `UPDATE loans
              SET return_requested_at = COALESCE(return_requested_at, NOW()),
                  returned_at = NOW()
            WHERE id = $1
           RETURNING ${LOAN_COLUMNS}`,
          [loanId]
        );
        await client.query('UPDATE items SET is_available = TRUE WHERE id = $1', [loan.item_id]);
        return updated.rows[0];
      });
    });
  }

  return { createRequest, listRequests, approveRequest, rejectRequest, listLoans, requestReturn, confirmReturn };
}

module.exports = { createLoanHandlers, AppError };

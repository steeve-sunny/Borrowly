const express = require('express');
const { createLoanHandlers } = require('../services/loanService');

// Usage: app.use('/api', createLoansRouter(db));
function createLoansRouter(db) {
  const handlers = createLoanHandlers(db);
  const router = express.Router();

  router.get('/loans', handlers.listLoans);
  router.patch('/loans/:id/return', handlers.returnLoan);

  return router;
}

module.exports = { createLoansRouter };

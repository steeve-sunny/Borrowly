// Same idea as test/items.test.js: no real database, no Express.
// fakeDb answers each SQL statement with a canned result, found by a piece of its text.

function responseRecorder() {
  return {
    statusCode: null,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; }
  };
}

// rules: [ [textInsideTheSql, { rows: [...] } | (sql, params) => result | throws], ... ]
// db.calls lists every statement that ran (including BEGIN / COMMIT / ROLLBACK).
function fakeDb(rules) {
  const calls = [];
  async function query(sql, params = []) {
    const text = sql.replace(/\s+/g, ' ').trim();
    calls.push({ sql: text, params });
    if (/^(BEGIN|COMMIT|ROLLBACK)$/.test(text)) return { rows: [] };
    for (const [part, result] of rules) {
      if (text.includes(part)) return typeof result === 'function' ? result(text, params) : result;
    }
    throw new Error(`fakeDb: no rule for: ${text}`);
  }
  return {
    calls,
    query,
    async connect() { return { query, release() {} }; },
    ran(part) { return calls.some((c) => c.sql.includes(part)); }
  };
}

module.exports = { responseRecorder, fakeDb };

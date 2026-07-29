// FetchSandbox reproduction probe — duplicate-webhook double-grant.
// Exercises acme's REAL grantSeats (src/services/entitlements.js). Only the
// Postgres boundary is emulated, and it emulates it faithfully: a unique index
// on (source, source_ref), so `on conflict do nothing` behaves like prod.
//
// Invariant: one webhook event => exactly one seat-grant row, even when the
// event is delivered twice (Stripe/Paddle retry at-least-once).
//   buggy grantSeats (no dedup) -> 2 inserts -> exit 1  (reproduced)
//   fixed grantSeats (on conflict) -> 1 insert -> exit 0 (verified)
const Module = require('module');
const _load = Module._load;

let inserts = 0;
const seen = new Set();
function fakeQuery(text, params) {
  if (/insert into workspace_seats/i.test(text)) {
    const onConflict = /on conflict/i.test(text);
    const key = `${params[2]}|${params[3]}`; // source | source_ref
    if (onConflict && seen.has(key)) return Promise.resolve({ rowCount: 0, rows: [] });
    seen.add(key);
    inserts++;
    return Promise.resolve({ rowCount: 1, rows: [] });
  }
  return Promise.resolve({ rowCount: 0, rows: [] });
}

Module._load = function (request) {
  if (request === 'pg') {
    return {
      Pool: class {
        query(t, p) { return fakeQuery(t, p); }
        async connect() { return { query: (t, p) => fakeQuery(t, p), release() {} }; }
      },
    };
  }
  return _load.apply(this, arguments);
};

process.env.DATABASE_URL = 'postgres://stub';

const { grantSeats } = require('./src/services/entitlements');

(async () => {
  const event = { provider: 'stripe', reference: 'evt_dup_1' };
  await grantSeats('ws_1', 3, event);
  await grantSeats('ws_1', 3, event); // SAME event redelivered (at-least-once)
  console.log(`PROBE: seat-grant inserts=${inserts} (expect 1)`);
  process.exit(inserts === 1 ? 0 : 1);
})();

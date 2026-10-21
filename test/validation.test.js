const test = require('node:test');
const assert = require('node:assert/strict');
const { categories, priorities, statuses, validEmail, validPassword, validText } = require('../src/validation');
const { loadConfig } = require('../src/config');
const { loadAuthenticatedUser } = require('../src/middleware');
const { MySQLSessionStore } = require('../src/session-store');

test('validation accepts supported values and rejects malformed input', () => {
  assert.equal(validEmail('student@example.edu'), true);
  assert.equal(validEmail('not-an-email'), false);
  assert.equal(validText(' A valid title ', 5, 150), true);
  assert.equal(validText('   ', 1, 10), false);
  assert.equal(validPassword('12345678'), true);
  assert.equal(validPassword('é'.repeat(37)), false);
  assert.ok(categories.includes('Facilities'));
  assert.ok(priorities.includes('high'));
  assert.ok(statuses.includes('resolved'));
});

test('configuration refuses a short session secret', () => {
  assert.throws(() => loadConfig({
    SESSION_SECRET: 'too-short',
    DB_HOST: 'localhost',
    DB_USER: 'root',
    DB_NAME: 'college_complaints'
  }), /at least 32 characters/);
});

test('authentication refreshes the current account role from the database', async () => {
  const middleware = loadAuthenticatedUser({
    query: async () => [[{ id: 12, full_name: 'Updated Name', email: 'staff@example.edu', role: 'staff' }]]
  });
  const req = { session: { user: { id: 12, fullName: 'Old Name', role: 'student' } } };
  let nextCalled = false;

  await middleware(req, { status() { return this; }, json() { return this; } }, () => { nextCalled = true; });

  assert.equal(nextCalled, true);
  assert.equal(req.session.user.role, 'staff');
  assert.equal(req.session.user.fullName, 'Updated Name');
});

test('authentication rejects and destroys a session for a disabled account', async () => {
  const middleware = loadAuthenticatedUser({ query: async () => [[]] });
  let destroyed = false;
  let statusCode;
  let response;
  const req = {
    session: {
      user: { id: 12, role: 'staff' },
      destroy(callback) { destroyed = true; callback(); }
    },
    clearCookie() {}
  };
  const res = {
    status(code) { statusCode = code; return this; },
    clearCookie() {},
    json(body) { response = body; return this; }
  };

  await middleware(req, res, () => assert.fail('Disabled account must not continue.'));

  assert.equal(destroyed, true);
  assert.equal(statusCode, 401);
  assert.match(response.error, /account is unavailable/);
});

test('MySQL session store saves and restores session data', async () => {
  const stored = new Map();
  const pool = {
    async execute(sql, params) {
      if (sql.startsWith('INSERT INTO sessions')) {
        stored.set(params[0], params[2]);
        return [{ affectedRows: 1 }];
      }
      if (sql.startsWith('SELECT data FROM sessions')) {
        const data = stored.get(params[0]);
        return [[data ? { data } : undefined].filter(Boolean)];
      }
      assert.fail(`Unexpected SQL: ${sql}`);
    }
  };
  const store = new MySQLSessionStore(pool);
  const sessionData = { user: { id: 7 }, cookie: { expires: new Date(Date.now() + 60_000) } };
  const save = (sid, data) => new Promise((resolve, reject) => {
    store.set(sid, data, (error) => error ? reject(error) : resolve());
  });
  const load = (sid) => new Promise((resolve, reject) => {
    store.get(sid, (error, data) => error ? reject(error) : resolve(data));
  });

  try {
    await save('session-id', sessionData);
    assert.equal(JSON.stringify(await load('session-id')), JSON.stringify(sessionData));
    assert.equal(await load('missing-session'), null);
  } finally {
    store.close();
  }
});

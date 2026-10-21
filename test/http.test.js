const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/app');

async function startApp(databaseOverride) {
  const pool = {
    async execute(sql) {
      if (sql.startsWith('SELECT data FROM sessions')) return [[], []];
      assert.fail(`Unexpected session query: ${sql}`);
    }
  };
  const db = databaseOverride || {
    pool,
    async query(sql) {
      assert.equal(sql, 'SELECT 1');
      return [[{ 1: 1 }], []];
    }
  };
  const { app, sessionStore } = createApp({
    config: {
      database: { host: 'localhost', port: 3306, user: 'test', password: '', database: 'test' },
      nodeEnv: 'test',
      sessionSecret: 'a-test-session-secret-that-is-long-enough'
    },
    db
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  return {
    baseUrl: `http://127.0.0.1:${server.address().port}`,
    close: async () => {
      sessionStore.close();
      await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  };
}

test('health endpoint checks the database and returns a healthy response', async (t) => {
  const service = await startApp();
  t.after(service.close);
  const response = await fetch(`${service.baseUrl}/api/health`);

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: 'ok', database: 'connected' });
});

test('complaint API rejects an unauthenticated session', async (t) => {
  const service = await startApp();
  t.after(service.close);
  const response = await fetch(`${service.baseUrl}/api/complaints`);

  assert.equal(response.status, 401);
  assert.equal((await response.json()).error, 'Please sign in to continue.');
});

test('registration creates a student and persists a session across requests', async (t) => {
  const users = [];
  const sessions = new Map();
  const pool = {
    async execute(sql, params) {
      if (sql.startsWith('SELECT data FROM sessions')) {
        const data = sessions.get(params[0]);
        return [[data ? { data } : undefined].filter(Boolean), []];
      }
      if (sql.startsWith('INSERT INTO sessions')) {
        sessions.set(params[0], params[2]);
        return [{ affectedRows: 1 }, []];
      }
      if (sql.startsWith('UPDATE sessions SET expires_at')) return [{ affectedRows: 1 }, []];
      if (sql.startsWith('DELETE FROM sessions WHERE sid')) {
        sessions.delete(params[0]);
        return [{ affectedRows: 1 }, []];
      }
      assert.fail(`Unexpected session query: ${sql}`);
    }
  };
  const db = {
    pool,
    async query(sql, params) {
      if (sql.startsWith('SELECT id FROM users WHERE email')) {
        return [users.filter((user) => user.email === params[0]).map(({ id }) => ({ id })), []];
      }
      if (sql.startsWith('INSERT INTO users')) {
        const user = {
          id: users.length + 1,
          full_name: params[0],
          email: params[1],
          password_hash: params[2],
          role: params[3],
          is_active: true
        };
        users.push(user);
        return [{ insertId: user.id }, []];
      }
      if (sql.startsWith('SELECT id, full_name, email, role FROM users')) {
        const user = users.find((entry) => entry.id === Number(params[0]) && entry.is_active);
        return [user ? [{
          id: user.id, full_name: user.full_name, email: user.email, role: user.role
        }] : [], []];
      }
      assert.fail(`Unexpected query: ${sql}`);
    }
  };
  const service = await startApp(db);
  t.after(service.close);

  const registration = await fetch(`${service.baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: 'New Student',
      email: 'new.student@example.edu',
      password: 'secure-password'
    })
  });
  assert.equal(registration.status, 201);
  assert.equal((await registration.json()).user.role, 'student');
  assert.ok(users[0].password_hash !== 'secure-password');
  const cookie = registration.headers.get('set-cookie').split(';')[0];

  users[0].role = 'staff';
  const activeSession = await fetch(`${service.baseUrl}/api/auth/me`, { headers: { Cookie: cookie } });
  assert.equal((await activeSession.json()).user.role, 'staff');

  users[0].is_active = false;
  const disabledSession = await fetch(`${service.baseUrl}/api/auth/me`, { headers: { Cookie: cookie } });
  assert.equal(disabledSession.status, 401);
});

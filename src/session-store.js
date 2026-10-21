const session = require('express-session');

class MySQLSessionStore extends session.Store {
  constructor(pool) {
    super();
    this.pool = pool;
    this.cleanupTimer = setInterval(() => {
      this.cleanupExpired().catch((error) => console.error('Session cleanup failed:', error));
    }, 15 * 60 * 1000);
    this.cleanupTimer.unref();
  }

  get(sid, callback) {
    this.pool.execute(
      'SELECT data FROM sessions WHERE sid = ? AND expires_at > ?',
      [sid, Date.now()]
    ).then(([rows]) => {
      callback(null, rows.length ? JSON.parse(rows[0].data) : null);
    }).catch(callback);
  }

  set(sid, sessionData, callback = () => {}) {
    const expiresAt = this.getExpiry(sessionData);
    this.pool.execute(
      `INSERT INTO sessions (sid, expires_at, data) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE expires_at = VALUES(expires_at), data = VALUES(data)`,
      [sid, expiresAt, JSON.stringify(sessionData)]
    ).then(() => callback()).catch(callback);
  }

  touch(sid, sessionData, callback = () => {}) {
    this.pool.execute(
      'UPDATE sessions SET expires_at = ? WHERE sid = ?',
      [this.getExpiry(sessionData), sid]
    ).then(() => callback()).catch(callback);
  }

  destroy(sid, callback = () => {}) {
    this.pool.execute('DELETE FROM sessions WHERE sid = ?', [sid])
      .then(() => callback()).catch(callback);
  }

  length(callback) {
    this.pool.execute('SELECT COUNT(*) AS count FROM sessions WHERE expires_at > ?', [Date.now()])
      .then(([rows]) => callback(null, Number(rows[0].count))).catch(callback);
  }

  clear(callback = () => {}) {
    this.pool.execute('DELETE FROM sessions').then(() => callback()).catch(callback);
  }

  close() {
    clearInterval(this.cleanupTimer);
  }

  async cleanupExpired() {
    await this.pool.execute('DELETE FROM sessions WHERE expires_at <= ?', [Date.now()]);
  }

  getExpiry(sessionData) {
    const expiry = sessionData.cookie && sessionData.cookie.expires
      ? new Date(sessionData.cookie.expires).getTime()
      : Date.now() + 24 * 60 * 60 * 1000;
    return Number.isFinite(expiry) ? expiry : Date.now() + 24 * 60 * 60 * 1000;
  }
}

module.exports = { MySQLSessionStore };

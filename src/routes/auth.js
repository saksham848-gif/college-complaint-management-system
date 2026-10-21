const express = require('express');
const bcrypt = require('bcrypt');
const { asyncRoute, loadAuthenticatedUser } = require('../middleware');
const { validEmail, validPassword, validText } = require('../validation');

function publicUser(user) {
  return { id: user.id, fullName: user.full_name, email: user.email, role: user.role };
}

function createAuthRouter({ db }) {
  const router = express.Router();

  router.post('/register', asyncRoute(async (req, res) => {
    const { fullName, email, password } = req.body || {};
    if (!validText(fullName, 2, 100) || !validEmail(email) || !validPassword(password)) {
      return res.status(400).json({
        error: 'Enter a name, a valid email, and a password of at least 8 characters (up to 72 UTF-8 bytes).'
      });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const [existing] = await db.query('SELECT id FROM users WHERE email = ?', [normalizedEmail]);
    if (existing.length) return res.status(409).json({ error: 'An account with this email already exists.' });

    const passwordHash = await bcrypt.hash(password, 12);
    let result;
    try {
      [result] = await db.query(
        'INSERT INTO users (full_name, email, password_hash, role) VALUES (?, ?, ?, ?)',
        [fullName.trim(), normalizedEmail, passwordHash, 'student']
      );
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') {
        return res.status(409).json({ error: 'An account with this email already exists.' });
      }
      throw error;
    }
    const user = { id: result.insertId, full_name: fullName.trim(), email: normalizedEmail, role: 'student' };
    await new Promise((resolve, reject) => req.session.regenerate((error) => error ? reject(error) : resolve()));
    req.session.user = publicUser(user);
    return res.status(201).json({ user: req.session.user });
  }));

  router.post('/login', asyncRoute(async (req, res) => {
    const { email, password } = req.body || {};
    if (!validEmail(email) || typeof password !== 'string' || Buffer.byteLength(password, 'utf8') > 72) {
      return res.status(400).json({ error: 'Enter a valid email and password.' });
    }
    const [rows] = await db.query(
      'SELECT id, full_name, email, password_hash, role FROM users WHERE email = ? AND is_active = TRUE',
      [email.trim().toLowerCase()]
    );
    if (!rows.length || !(await bcrypt.compare(password, rows[0].password_hash))) {
      return res.status(401).json({ error: 'Email or password is incorrect.' });
    }

    const user = publicUser(rows[0]);
    await new Promise((resolve, reject) => req.session.regenerate((error) => error ? reject(error) : resolve()));
    req.session.user = user;
    return res.json({ user });
  }));

  router.get('/me', loadAuthenticatedUser(db), (req, res) => {
    return res.json({ user: req.session.user });
  });

  router.post('/logout', (req, res, next) => {
    req.session.destroy((error) => {
      if (error) return next(error);
      res.clearCookie('college.sid', { httpOnly: true, sameSite: 'lax' });
      return res.json({ message: 'You have signed out.' });
    });
  });

  return router;
}

module.exports = { createAuthRouter };

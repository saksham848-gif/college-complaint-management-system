function loadAuthenticatedUser(db) {
  return asyncRoute(async (req, res, next) => {
    if (!req.session.user) {
      return res.status(401).json({ error: 'Please sign in to continue.' });
    }
    const [rows] = await db.query(
      'SELECT id, full_name, email, role FROM users WHERE id = ? AND is_active = TRUE',
      [req.session.user.id]
    );
    if (!rows.length) {
      await new Promise((resolve, reject) => req.session.destroy((error) => error ? reject(error) : resolve()));
      res.clearCookie('college.sid', { httpOnly: true, sameSite: 'lax' });
      return res.status(401).json({ error: 'This account is unavailable. Please contact an administrator.' });
    }
    req.session.user = {
      id: rows[0].id,
      fullName: rows[0].full_name,
      email: rows[0].email,
      role: rows[0].role
    };
    return next();
  });
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.session.user || !roles.includes(req.session.user.role)) {
      return res.status(403).json({ error: 'You do not have permission to perform this action.' });
    }
    return next();
  };
}

function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

module.exports = { loadAuthenticatedUser, requireRole, asyncRoute };

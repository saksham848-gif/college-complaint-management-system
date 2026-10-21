const express = require('express');
const { loadAuthenticatedUser, requireRole, asyncRoute } = require('../middleware');

function createAdminRouter({ db }) {
  const router = express.Router();
  router.use(loadAuthenticatedUser(db), requireRole('admin'));

  router.get('/users', asyncRoute(async (req, res) => {
    const [users] = await db.query(
      'SELECT id, full_name AS fullName, email, role, is_active AS isActive, created_at AS createdAt FROM users ORDER BY created_at DESC'
    );
    return res.json({ users });
  }));

  router.patch('/users/:id', asyncRoute(async (req, res) => {
    if (!/^\d+$/.test(req.params.id) || !Number.isSafeInteger(Number(req.params.id)) || Number(req.params.id) <= 0) {
      return res.status(400).json({ error: 'User ID must be a positive integer.' });
    }
    const { role, isActive } = req.body || {};
    if ((role !== undefined && !['student', 'staff'].includes(role))
      || (isActive !== undefined && typeof isActive !== 'boolean')
      || (role === undefined && isActive === undefined)) {
      return res.status(400).json({ error: 'Set a valid student/staff role or an active status.' });
    }

    const [rows] = await db.query('SELECT role FROM users WHERE id = ?', [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'User not found.' });
    if (rows[0].role === 'admin') {
      return res.status(400).json({ error: 'Administrator accounts cannot be changed here.' });
    }
    await db.query(
      'UPDATE users SET role = COALESCE(?, role), is_active = COALESCE(?, is_active) WHERE id = ?',
      [role || null, isActive === undefined ? null : isActive, req.params.id]
    );
    return res.json({ message: 'User updated.' });
  }));

  router.post('/complaints/:id/assign', asyncRoute(async (req, res) => {
    if (!/^\d+$/.test(req.params.id) || !Number.isSafeInteger(Number(req.params.id)) || Number(req.params.id) <= 0) {
      return res.status(400).json({ error: 'Complaint ID must be a positive integer.' });
    }
    const staffId = Number(req.body && req.body.staffId);
    if (!Number.isSafeInteger(staffId) || staffId <= 0) {
      return res.status(400).json({ error: 'Choose a valid staff member.' });
    }

    const connection = await db.pool.getConnection();
    try {
      await connection.beginTransaction();
      const [staffRows] = await connection.execute(
        'SELECT id FROM users WHERE id = ? AND role = ? AND is_active = TRUE',
        [staffId, 'staff']
      );
      if (!staffRows.length) {
        await connection.rollback();
        return res.status(400).json({ error: 'Choose an active staff account.' });
      }
      const [complaintRows] = await connection.execute(
        'SELECT assigned_to FROM complaints WHERE id = ? FOR UPDATE',
        [req.params.id]
      );
      if (!complaintRows.length) {
        await connection.rollback();
        return res.status(404).json({ error: 'Complaint not found.' });
      }
      const [result] = await connection.execute(
        'UPDATE complaints SET assigned_to = ? WHERE id = ?',
        [staffId, req.params.id]
      );
      await connection.execute(
        'INSERT INTO complaint_assignments (complaint_id, staff_id, assigned_by) VALUES (?, ?, ?)',
        [req.params.id, staffId, req.session.user.id]
      );
      await connection.execute(
        'INSERT INTO complaint_history (complaint_id, changed_by, remark) VALUES (?, ?, ?)',
        [req.params.id, req.session.user.id, `Assigned to staff member #${staffId}`]
      );
      await connection.commit();
      return res.json({ message: 'Complaint assigned.' });
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }));

  router.get('/overview', asyncRoute(async (req, res) => {
    const [rows] = await db.query(
      'SELECT status, COUNT(*) AS count FROM complaints GROUP BY status'
    );
    const counts = { total: 0, submitted: 0, in_progress: 0, resolved: 0, rejected: 0 };
    for (const row of rows) {
      counts[row.status] = Number(row.count);
      counts.total += Number(row.count);
    }
    return res.json({ counts });
  }));

  return router;
}

module.exports = { createAdminRouter };

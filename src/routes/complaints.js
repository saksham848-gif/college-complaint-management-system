const express = require('express');
const { loadAuthenticatedUser, requireRole, asyncRoute } = require('../middleware');
const { categories, priorities, statuses, validText } = require('../validation');

function validId(value) {
  return /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) && Number(value) > 0;
}

function createComplaintRouter({ db }) {
  const router = express.Router();

  router.use(loadAuthenticatedUser(db));

  router.post('/', requireRole('student'), asyncRoute(async (req, res) => {
    const { title, category, description, priority = 'medium' } = req.body || {};
    if (!validText(title, 5, 150) || !categories.includes(category)
      || !validText(description, 10, 5000) || !priorities.includes(priority)) {
      return res.status(400).json({ error: 'Check the complaint title, category, description, and priority.' });
    }

    const connection = await db.pool.getConnection();
    try {
      await connection.beginTransaction();
      const [result] = await connection.execute(
        'INSERT INTO complaints (student_id, title, category, description, priority) VALUES (?, ?, ?, ?, ?)',
        [req.session.user.id, title.trim(), category, description.trim(), priority]
      );
      await connection.execute(
        'INSERT INTO complaint_history (complaint_id, changed_by, old_status, new_status, remark) VALUES (?, ?, NULL, ?, ?)',
        [result.insertId, req.session.user.id, 'submitted', 'Complaint submitted']
      );
      await connection.commit();
      return res.status(201).json({ id: result.insertId, message: 'Complaint submitted.' });
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }));

  router.get('/', asyncRoute(async (req, res) => {
    const user = req.session.user;
    let where;
    let params;
    if (user.role === 'student') {
      where = 'c.student_id = ?';
      params = [user.id];
    } else if (user.role === 'staff') {
      where = '(c.assigned_to = ? OR c.assigned_to IS NULL)';
      params = [user.id];
    } else {
      where = '1 = 1';
      params = [];
    }

    const [complaints] = await db.query(
      `SELECT c.id, c.student_id AS studentId, c.assigned_to AS assignedTo,
        c.title, c.category, c.description, c.priority, c.status,
        c.created_at AS createdAt, c.updated_at AS updatedAt,
        student.full_name AS studentName, staff.full_name AS staffName
       FROM complaints c
       JOIN users student ON student.id = c.student_id
       LEFT JOIN users staff ON staff.id = c.assigned_to
       WHERE ${where}
       ORDER BY c.updated_at DESC, c.id DESC`,
      params
    );
    if (complaints.length) {
      const ids = complaints.map((complaint) => complaint.id);
      const placeholders = ids.map(() => '?').join(', ');
      const [history] = await db.query(
        `SELECT h.id, h.complaint_id AS complaintId, h.old_status AS oldStatus,
          h.new_status AS newStatus, h.remark, h.created_at AS createdAt, u.full_name AS changedBy
         FROM complaint_history h JOIN users u ON u.id = h.changed_by
         WHERE h.complaint_id IN (${placeholders}) ORDER BY h.created_at DESC, h.id DESC`,
        ids
      );
      const historyByComplaint = new Map();
      for (const entry of history) {
        if (!historyByComplaint.has(entry.complaintId)) historyByComplaint.set(entry.complaintId, []);
        historyByComplaint.get(entry.complaintId).push(entry);
      }
      for (const complaint of complaints) {
        complaint.history = historyByComplaint.get(complaint.id) || [];
      }
    }
    return res.json({ complaints });
  }));

  router.post('/:id/claim', requireRole('staff'), asyncRoute(async (req, res) => {
    if (!validId(req.params.id)) return res.status(400).json({ error: 'Complaint ID must be a positive integer.' });
    const connection = await db.pool.getConnection();
    try {
      await connection.beginTransaction();
      const [result] = await connection.execute(
        'UPDATE complaints SET assigned_to = ? WHERE id = ? AND assigned_to IS NULL',
        [req.session.user.id, req.params.id]
      );
      if (!result.affectedRows) {
        await connection.rollback();
        return res.status(409).json({ error: 'This complaint is no longer available to claim.' });
      }
      await connection.execute(
        'INSERT INTO complaint_assignments (complaint_id, staff_id, assigned_by) VALUES (?, ?, ?)',
        [req.params.id, req.session.user.id, req.session.user.id]
      );
      await connection.execute(
        'INSERT INTO complaint_history (complaint_id, changed_by, remark) VALUES (?, ?, ?)',
        [req.params.id, req.session.user.id, 'Complaint claimed by staff']
      );
      await connection.commit();
      return res.json({ message: 'Complaint assigned to you.' });
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }));

  router.patch('/:id/status', requireRole('staff', 'admin'), asyncRoute(async (req, res) => {
    if (!validId(req.params.id)) return res.status(400).json({ error: 'Complaint ID must be a positive integer.' });
    const { status, remark = '' } = req.body || {};
    if (!statuses.includes(status) || (remark && !validText(remark, 1, 1000))) {
      return res.status(400).json({ error: 'Choose a valid status and keep remarks under 1,000 characters.' });
    }
    const connection = await db.pool.getConnection();
    try {
      await connection.beginTransaction();
      const isAdmin = req.session.user.role === 'admin';
      const [rows] = await connection.execute(
        `SELECT status FROM complaints WHERE id = ? ${isAdmin ? '' : 'AND assigned_to = ?'} FOR UPDATE`,
        isAdmin ? [req.params.id] : [req.params.id, req.session.user.id]
      );
      if (!rows.length) {
        await connection.rollback();
        return res.status(404).json({ error: 'Assigned complaint not found.' });
      }
      await connection.execute('UPDATE complaints SET status = ? WHERE id = ?', [status, req.params.id]);
      await connection.execute(
        'INSERT INTO complaint_history (complaint_id, changed_by, old_status, new_status, remark) VALUES (?, ?, ?, ?, ?)',
        [req.params.id, req.session.user.id, rows[0].status, status, remark.trim() || null]
      );
      await connection.commit();
      return res.json({ message: 'Complaint status updated.' });
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }));

  return router;
}

module.exports = { createComplaintRouter };

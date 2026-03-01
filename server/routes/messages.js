import { Router } from 'express';
import { dbGet, dbAll, dbRun } from '../db.js';

const router = Router();

router.get('/', (req, res) => {
  const limit = parseInt(req.query.limit) || 50;
  const offset = parseInt(req.query.offset) || 0;
  const rows = dbAll(`
    SELECT m.*, u.display_name as sender_name, u.avatar_color
    FROM messages m
    JOIN users u ON m.sender_id = u.id
    ORDER BY m.created_at DESC
    LIMIT ? OFFSET ?
  `, [limit, offset]);
  res.json(rows.reverse());
});

router.post('/', (req, res) => {
  const { text, is_preset } = req.body;
  if (!text) return res.status(400).json({ error: 'Text required' });

  const result = dbRun(
    'INSERT INTO messages (sender_id, text, is_preset) VALUES (?,?,?)',
    [req.user.id, text, is_preset ? 1 : 0]
  );

  const msg = dbGet(`
    SELECT m.*, u.display_name as sender_name, u.avatar_color
    FROM messages m
    JOIN users u ON m.sender_id = u.id
    WHERE m.id = ?
  `, [result.lastInsertRowid]);

  // Notify recipient
  const otherRole = req.user.role === 'admin' ? 'driver' : 'admin';
  const otherUser = dbGet('SELECT id FROM users WHERE role = ?', [otherRole]);
  if (otherUser) {
    dbRun(`INSERT INTO notifications (user_id, type, title, body) VALUES (?,?,?,?)`,
      [otherUser.id, 'new_message', `Message from ${req.user.display_name}`, text]);
  }

  res.status(201).json(msg);
});

router.put('/read', (req, res) => {
  dbRun(`UPDATE messages SET read_at = datetime('now') WHERE sender_id != ? AND read_at IS NULL`,
    [req.user.id]);
  res.json({ success: true });
});

export default router;

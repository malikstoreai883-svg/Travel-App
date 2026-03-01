import { Router } from 'express';
import { dbGet, dbAll, dbRun } from '../db.js';

const router = Router();

router.get('/', (req, res) => {
    const rows = dbAll(`
    SELECT * FROM notifications
    WHERE user_id = ?
    ORDER BY created_at DESC
    LIMIT 30
  `, [req.user.id]);
    res.json(rows);
});

router.get('/unread-count', (req, res) => {
    const result = dbGet(
        'SELECT COUNT(*) as count FROM notifications WHERE user_id = ? AND read = 0',
        [req.user.id]
    );
    res.json({ count: result?.count || 0 });
});

// Must be before /:id/read to avoid treating "read-all" as an :id
router.put('/read-all', (req, res) => {
    dbRun('UPDATE notifications SET read = 1 WHERE user_id = ?', [req.user.id]);
    res.json({ success: true });
});

router.put('/:id/read', (req, res) => {
    dbRun('UPDATE notifications SET read = 1 WHERE id = ? AND user_id = ?',
        [Number(req.params.id), req.user.id]);
    res.json({ success: true });
});

export default router;

import { Router } from 'express';
import { dbGet, dbAll, dbRun } from '../db.js';

const router = Router();

// Get rides
router.get('/', (req, res) => {
    const { status, from, to, date } = req.query;
    let sql = 'SELECT * FROM rides WHERE 1=1';
    const params = [];

    if (status) { sql += ' AND status = ?'; params.push(status); }
    if (date) { sql += ' AND date = ?'; params.push(date); }
    if (from) { sql += ' AND date >= ?'; params.push(from); }
    if (to) { sql += ' AND date <= ?'; params.push(to); }

    sql += ' ORDER BY date DESC, pickup_time ASC';
    res.json(dbAll(sql, params));
});

router.get('/:id', (req, res) => {
    const ride = dbGet('SELECT * FROM rides WHERE id = ?', [Number(req.params.id)]);
    if (!ride) return res.status(404).json({ error: 'Ride not found' });
    res.json(ride);
});

// Update ride status
router.put('/:id', (req, res) => {
    const ride = dbGet('SELECT * FROM rides WHERE id = ?', [Number(req.params.id)]);
    if (!ride) return res.status(404).json({ error: 'Ride not found' });

    const { status, notes, driver_notes } = req.body;
    const updates = [];
    const params = [];

    if (status) {
        const validTransitions = {
            'scheduled': ['in_progress', 'completed', 'cancelled'],
            'in_progress': ['completed', 'cancelled'],
            'completed': [],
            'cancelled': ['scheduled'],
            'day_off': [],
            'no_ride': []
        };
        if (!validTransitions[ride.status]?.includes(status)) {
            return res.status(400).json({ error: `Cannot transition from ${ride.status} to ${status}` });
        }
        updates.push('status = ?'); params.push(status);
        if (status === 'in_progress') { updates.push("started_at = datetime('now')"); }
        if (status === 'completed') { updates.push("started_at = COALESCE(started_at, datetime('now'))"); updates.push("completed_at = datetime('now')"); }
    }

    if (notes !== undefined) { updates.push('notes = ?'); params.push(notes); }
    if (driver_notes !== undefined) { updates.push('driver_notes = ?'); params.push(driver_notes); }

    if (updates.length === 0) return res.status(400).json({ error: 'No updates provided' });

    params.push(Number(req.params.id));
    dbRun(`UPDATE rides SET ${updates.join(', ')} WHERE id = ?`, params);

    // Notify other user
    const otherRole = req.user.role === 'admin' ? 'driver' : 'admin';
    const otherUser = dbGet('SELECT id FROM users WHERE role = ?', [otherRole]);
    if (otherUser && status) {
        const titles = {
            'in_progress': 'Ride Started',
            'completed': 'Ride Completed',
            'cancelled': 'Ride Cancelled',
            'scheduled': 'Ride Rescheduled'
        };
        dbRun(`INSERT INTO notifications (user_id, type, title, body, ride_id) VALUES (?,?,?,?,?)`,
            [otherUser.id, 'ride_status', titles[status] || 'Ride Updated',
            `Ride on ${ride.date} at ${ride.pickup_time} is now ${status.replace('_', ' ')}`, ride.id]);
    }

    const updated = dbGet('SELECT * FROM rides WHERE id = ?', [Number(req.params.id)]);
    res.json(updated);
});

// Delete ride (admin only)
router.delete('/:id', (req, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin only' });
    const ride = dbGet('SELECT * FROM rides WHERE id = ?', [Number(req.params.id)]);
    if (!ride) return res.status(404).json({ error: 'Ride not found' });
    dbRun('DELETE FROM rides WHERE id = ?', [Number(req.params.id)]);
    res.json({ success: true });
});

export default router;

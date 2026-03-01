import { Router } from 'express';
import { dbGet, dbAll, dbRun } from '../db.js';

const router = Router();

// Get schedules — optional query: ?from=YYYY-MM-DD&to=YYYY-MM-DD
router.get('/', (req, res) => {
  const { from, to } = req.query;
  let rows;
  if (from && to) {
    rows = dbAll('SELECT * FROM schedules WHERE date BETWEEN ? AND ? ORDER BY date, pickup_time', [from, to]);
  } else if (from) {
    rows = dbAll('SELECT * FROM schedules WHERE date >= ? ORDER BY date, pickup_time', [from]);
  } else {
    rows = dbAll(`SELECT * FROM schedules WHERE date >= date('now','-7 days') ORDER BY date, pickup_time`);
  }
  res.json(rows);
});

router.get('/:id', (req, res) => {
  const row = dbGet('SELECT * FROM schedules WHERE id = ?', [Number(req.params.id)]);
  if (!row) return res.status(404).json({ error: 'Schedule not found' });
  res.json(row);
});

// Create schedule (admin only)
router.post('/', (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin only' });
  try {
    const {
      date, pickup_time, pickup_location, drop_location,
      return_pickup_time, return_pickup_location, return_drop_location, notes, is_day_off, is_no_ride
    } = req.body;
    if (!date || !pickup_time) return res.status(400).json({ error: 'Date and pickup_time required' });

    const pLoc = pickup_location || 'Abu Dhabi (Home)';
    const dLoc = drop_location || 'Dubai Mall';

    const result = dbRun(`
      INSERT INTO schedules (date, pickup_time, pickup_location, drop_location,
        return_pickup_time, return_pickup_location, return_drop_location, notes, created_by)
      VALUES (?,?,?,?,?,?,?,?,?)
    `, [date, pickup_time, pLoc, dLoc,
      return_pickup_time || null, return_pickup_location || null, return_drop_location || null,
      notes || null, req.user.id]);

    const scheduleId = result.lastInsertRowid;
    const schedule = dbGet('SELECT * FROM schedules WHERE id = ?', [scheduleId]);

    // Create ride record
    if (is_day_off) {
      dbRun(`INSERT INTO rides (schedule_id, date, pickup_time, route, status, notes)
        VALUES (?,?,?,?,?,?)`,
        [scheduleId, date, '00:00', '🚫 DAY OFF', 'day_off', notes || 'Day Off']);
    } else if (is_no_ride) {
      dbRun(`INSERT INTO rides (schedule_id, date, pickup_time, route, status, notes)
        VALUES (?,?,?,?,?,?)`,
        [scheduleId, date, '00:00', '🚫 NO RIDE', 'no_ride', notes || 'No Ride']);
    } else {
      dbRun(`INSERT INTO rides (schedule_id, date, pickup_time, route, status, notes)
        VALUES (?,?,?,?,?,?)`,
        [scheduleId, date, pickup_time, `${pLoc} → ${dLoc}`, 'scheduled', notes || null]);

      // Return ride
      if (return_pickup_time) {
        const rFrom = return_pickup_location || 'Dubai Mall';
        const rTo = return_drop_location || 'Abu Dhabi (Home)';
        dbRun(`INSERT INTO rides (schedule_id, date, pickup_time, route, status, notes)
          VALUES (?,?,?,?,?,?)`,
          [scheduleId, date, return_pickup_time, `${rFrom} → ${rTo}`, 'scheduled', notes || null]);
      }
    }

    // Notify driver
    const driver = dbGet("SELECT id FROM users WHERE role = 'driver'");
    if (driver) {
      const msg = is_day_off ? `Day off scheduled for ${date}` : `Ride scheduled for ${date} at ${pickup_time}`;
      dbRun(`INSERT INTO notifications (user_id, type, title, body, ride_id) VALUES (?,?,?,?,?)`,
        [driver.id, 'schedule_update', is_day_off ? '🗓 Day Off' : 'New Schedule', msg, scheduleId]);
    }

    res.status(201).json(schedule);
  } catch (err) {
    console.error('Schedule create error:', err);
    res.status(500).json({ error: 'Failed to create schedule' });
  }
});

// Update schedule (admin only)
router.put('/:id', (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin only' });
  const {
    date, pickup_time, pickup_location, drop_location,
    return_pickup_time, return_pickup_location, return_drop_location, notes
  } = req.body;

  const existing = dbGet('SELECT * FROM schedules WHERE id = ?', [Number(req.params.id)]);
  if (!existing) return res.status(404).json({ error: 'Schedule not found' });

  dbRun(`
    UPDATE schedules SET date=?, pickup_time=?, pickup_location=?, drop_location=?,
      return_pickup_time=?, return_pickup_location=?, return_drop_location=?, notes=?,
      updated_at=datetime('now')
    WHERE id=?
  `, [
    date || existing.date,
    pickup_time || existing.pickup_time,
    pickup_location || existing.pickup_location,
    drop_location || existing.drop_location,
    return_pickup_time !== undefined ? return_pickup_time : existing.return_pickup_time,
    return_pickup_location !== undefined ? return_pickup_location : existing.return_pickup_location,
    return_drop_location !== undefined ? return_drop_location : existing.return_drop_location,
    notes !== undefined ? notes : existing.notes,
    Number(req.params.id)
  ]);

  // Notify driver
  const driver = dbGet("SELECT id FROM users WHERE role = 'driver'");
  if (driver) {
    dbRun(`INSERT INTO notifications (user_id, type, title, body, ride_id) VALUES (?,?,?,?,?)`,
      [driver.id, 'schedule_update', 'Schedule Updated',
      `Ride on ${date || existing.date} has been updated`, Number(req.params.id)]);
  }

  const updated = dbGet('SELECT * FROM schedules WHERE id = ?', [Number(req.params.id)]);
  res.json(updated);
});

// Delete
router.delete('/:id', (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin only' });
  dbRun('DELETE FROM rides WHERE schedule_id = ?', [Number(req.params.id)]);
  dbRun('DELETE FROM schedules WHERE id = ?', [Number(req.params.id)]);
  res.json({ success: true });
});

export default router;

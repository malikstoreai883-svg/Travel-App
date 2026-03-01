import { Router } from 'express';
import { dbAll } from '../db.js';

const router = Router();

router.get('/', (req, res) => {
  const { from, to } = req.query;
  if (!from || !to) return res.status(400).json({ error: 'from and to dates required' });

  const rides = dbAll(`
    SELECT * FROM rides
    WHERE date BETWEEN ? AND ?
    ORDER BY date ASC, pickup_time ASC
  `, [from, to]);

  const todayStr = new Date().toISOString().split('T')[0];

  // Group rides by date (each day = 1 payment unit regardless of back-and-forth)
  const dayMap = {};
  for (const r of rides) {
    if (!dayMap[r.date]) {
      dayMap[r.date] = { date: r.date, rides: [], status: 'scheduled' };
    }
    dayMap[r.date].rides.push(r);
    // Day status: if ANY ride is completed, day counts as completed
    if (r.status === 'completed') dayMap[r.date].status = 'completed';
    else if (r.status === 'in_progress' && dayMap[r.date].status !== 'completed') dayMap[r.date].status = 'in_progress';
    else if (r.status === 'cancelled' && dayMap[r.date].status === 'scheduled') dayMap[r.date].status = 'cancelled';
  }

  const days = Object.values(dayMap);
  const totalDays = days.length;
  const completedDays = days.filter(d => d.status === 'completed').length;
  const cancelledDays = days.filter(d => d.status === 'cancelled').length;
  const scheduledDays = days.filter(d => d.status === 'scheduled').length;
  const missedDays = days.filter(d => d.status === 'scheduled' && d.date < todayStr).length;

  res.json({
    from, to,
    rides,
    days,
    summary: {
      total_days: totalDays,
      completed_days: completedDays,
      cancelled_days: cancelledDays,
      scheduled_days: scheduledDays,
      missed_days: missedDays,
      total_rides: rides.length
    }
  });
});

export default router;

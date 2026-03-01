import initSqlJs from 'sql.js';
import bcrypt from 'bcryptjs';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(__dirname, '..', 'data');
const dbPath = path.join(dataDir, 'rides.db');

let db = null;
let SQL = null;

export async function initDb() {
  if (db) return db;

  if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

  SQL = await initSqlJs();

  if (fs.existsSync(dbPath)) {
    const buffer = fs.readFileSync(dbPath);
    db = new SQL.Database(buffer);
  } else {
    db = new SQL.Database();
  }

  initSchema();
  seedUsers();
  saveDb();
  return db;
}

function saveDb() {
  const data = db.export();
  const buffer = Buffer.from(data);
  fs.writeFileSync(dbPath, buffer);
}

// Auto-save periodically
setInterval(() => { if (db) saveDb(); }, 5000);

function initSchema() {
  db.run(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      display_name TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('admin','driver')),
      avatar_color TEXT DEFAULT '#6C63FF'
    )
  `);
  db.run(`
    CREATE TABLE IF NOT EXISTS schedules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL,
      pickup_time TEXT NOT NULL,
      pickup_location TEXT NOT NULL DEFAULT 'Abu Dhabi (Home)',
      drop_location TEXT NOT NULL DEFAULT 'Dubai Mall',
      return_pickup_time TEXT,
      return_pickup_location TEXT,
      return_drop_location TEXT,
      notes TEXT,
      created_by INTEGER,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    )
  `);
  db.run(`
    CREATE TABLE IF NOT EXISTS rides (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      schedule_id INTEGER,
      date TEXT NOT NULL,
      pickup_time TEXT NOT NULL,
      route TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'scheduled'
        CHECK(status IN ('scheduled','in_progress','completed','cancelled','day_off','no_ride')),
      started_at TEXT,
      completed_at TEXT,
      notes TEXT,
      driver_notes TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    )
  `);
  db.run(`
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sender_id INTEGER NOT NULL,
      text TEXT NOT NULL,
      is_preset INTEGER DEFAULT 0,
      read_at TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    )
  `);
  db.run(`
    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT,
      read INTEGER DEFAULT 0,
      ride_id INTEGER,
      created_at TEXT DEFAULT (datetime('now'))
    )
  `);

  // Create indexes (ignore if already exist)
  try { db.run('CREATE INDEX idx_schedules_date ON schedules(date)'); } catch { }
  try { db.run('CREATE INDEX idx_rides_date ON rides(date)'); } catch { }
  try { db.run('CREATE INDEX idx_rides_status ON rides(status)'); } catch { }
  try { db.run('CREATE INDEX idx_messages_created ON messages(created_at)'); } catch { }
  try { db.run('CREATE INDEX idx_notifications_user ON notifications(user_id)'); } catch { }
}

function seedUsers() {
  const result = db.exec('SELECT COUNT(*) as c FROM users');
  const count = result[0]?.values[0]?.[0] || 0;
  if (count === 0) {
    const salt = bcrypt.genSaltSync(10);
    db.run('INSERT INTO users (username, password_hash, display_name, role, avatar_color) VALUES (?,?,?,?,?)',
      ['keshab', bcrypt.hashSync('keshab123', salt), 'Keshab', 'admin', '#6C63FF']);
    db.run('INSERT INTO users (username, password_hash, display_name, role, avatar_color) VALUES (?,?,?,?,?)',
      ['hamza', bcrypt.hashSync('hamza123', salt), 'Hamza', 'driver', '#00C9A7']);
  }
}

// ===== HELPER WRAPPERS (to mimic better-sqlite3-like API) =====

export function dbGet(sql, params = []) {
  const stmt = db.prepare(sql);
  if (params.length) stmt.bind(params);
  if (stmt.step()) {
    const columns = stmt.getColumnNames();
    const values = stmt.get();
    stmt.free();
    const row = {};
    columns.forEach((col, i) => row[col] = values[i]);
    return row;
  }
  stmt.free();
  return null;
}

export function dbAll(sql, params = []) {
  const stmt = db.prepare(sql);
  if (params.length) stmt.bind(params);
  const results = [];
  const columns = stmt.getColumnNames();
  while (stmt.step()) {
    const values = stmt.get();
    const row = {};
    columns.forEach((col, i) => row[col] = values[i]);
    results.push(row);
  }
  stmt.free();
  return results;
}

export function dbRun(sql, params = []) {
  db.run(sql, params);
  saveDb();
  // Return last insert id using prepared statement
  const stmt = db.prepare('SELECT last_insert_rowid() as id');
  stmt.step();
  const lastId = stmt.get()[0];
  stmt.free();
  return { lastInsertRowid: lastId };
}

export function getDb() { return db; }
export default initDb;

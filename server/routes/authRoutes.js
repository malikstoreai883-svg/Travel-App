import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { dbGet } from '../db.js';
import { signToken } from '../auth.js';

const router = Router();

router.post('/login', (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) {
        return res.status(400).json({ error: 'Username and password required' });
    }
    const user = dbGet('SELECT * FROM users WHERE username = ?', [username]);
    if (!user || !bcrypt.compareSync(password, user.password_hash)) {
        return res.status(401).json({ error: 'Invalid credentials' });
    }
    const token = signToken(user);
    res.json({
        token,
        user: {
            id: user.id,
            username: user.username,
            display_name: user.display_name,
            role: user.role,
            avatar_color: user.avatar_color
        }
    });
});

router.get('/me', (req, res) => {
    const user = dbGet('SELECT id, username, display_name, role, avatar_color FROM users WHERE id = ?', [req.user.id]);
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(user);
});

export default router;

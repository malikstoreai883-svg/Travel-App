import jwt from 'jsonwebtoken';

const SECRET = 'keshab-ride-scheduler-secret-2024';

export function signToken(user) {
    return jwt.sign(
        { id: user.id, username: user.username, role: user.role, display_name: user.display_name },
        SECRET,
        { expiresIn: '7d' }
    );
}

export function verifyToken(token) {
    return jwt.verify(token, SECRET);
}

export function authMiddleware(req, res, next) {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
        return res.status(401).json({ error: 'Unauthorized' });
    }
    try {
        req.user = verifyToken(header.split(' ')[1]);
        next();
    } catch {
        return res.status(401).json({ error: 'Invalid token' });
    }
}

export default { signToken, verifyToken, authMiddleware };

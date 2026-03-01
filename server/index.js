import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { initDb } from './db.js';
import { authMiddleware, verifyToken } from './auth.js';
import authRoutes from './routes/authRoutes.js';
import schedulesRoutes from './routes/schedules.js';
import ridesRoutes from './routes/rides.js';
import messagesRoutes from './routes/messages.js';
import reportsRoutes from './routes/reports.js';
import notificationsRoutes from './routes/notifications.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function start() {
    // Init database (async for sql.js WASM loading)
    await initDb();

    const app = express();
    const httpServer = createServer(app);
    const io = new Server(httpServer, {
        cors: { origin: '*', methods: ['GET', 'POST', 'PUT', 'DELETE'] }
    });

    // Middleware
    app.use(cors());
    app.use(express.json());

    // Request Logging
    app.use((req, res, next) => {
        console.log(`  → ${req.method} ${req.url}`);
        next();
    });

    // Public routes
    app.use('/api/auth', authRoutes);

    // Protected routes
    app.use('/api/schedules', authMiddleware, schedulesRoutes);
    app.use('/api/rides', authMiddleware, ridesRoutes);
    app.use('/api/messages', authMiddleware, messagesRoutes);
    app.use('/api/reports', authMiddleware, reportsRoutes);
    app.use('/api/notifications', authMiddleware, notificationsRoutes);

    // Socket.io auth & events
    const connectedUsers = new Map();

    io.use((socket, next) => {
        const token = socket.handshake.auth?.token;
        if (!token) return next(new Error('Authentication required'));
        try {
            socket.user = verifyToken(token);
            next();
        } catch {
            next(new Error('Invalid token'));
        }
    });

    io.on('connection', (socket) => {
        console.log(`  ✓ ${socket.user.display_name} connected`);
        connectedUsers.set(socket.user.id, socket.id);

        socket.on('chat:message', (msg) => {
            io.emit('chat:message', msg);
        });
        socket.on('ride:statusUpdate', (ride) => {
            io.emit('ride:statusUpdate', ride);
        });
        socket.on('schedule:updated', (schedule) => {
            io.emit('schedule:updated', schedule);
        });
        socket.on('notification:new', (notification) => {
            const targetSocketId = connectedUsers.get(notification.user_id);
            if (targetSocketId) io.to(targetSocketId).emit('notification:new', notification);
        });
        socket.on('disconnect', () => {
            connectedUsers.delete(socket.user.id);
            console.log(`  ✗ ${socket.user.display_name} disconnected`);
        });
    });

    app.set('io', io);

    // Serve built frontend in production
    const distPath = path.join(__dirname, '..', 'dist');
    if (fs.existsSync(distPath)) {
        app.use(express.static(distPath));
        app.get('*', (req, res) => {
            if (!req.path.startsWith('/api') && !req.path.startsWith('/socket.io')) {
                res.sendFile(path.join(distPath, 'index.html'));
            }
        });
        console.log('  📦 Serving production build from dist/');
    }

    const PORT = process.env.PORT || 3001;
    httpServer.listen(PORT, '0.0.0.0', () => {
        console.log(`\n  🚗 Keshab Private Ride Scheduler`);
        console.log(`  Server running on port ${PORT}`);
        console.log(`  API: http://0.0.0.0:${PORT}/api\n`);
    });
}

start().catch(err => {
    console.error('Failed to start server:', err);
    process.exit(1);
});

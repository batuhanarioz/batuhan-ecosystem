import express from 'express';
import mongoose from 'mongoose';
import cors from 'cors';
import dotenv from 'dotenv';
import jwt from 'jsonwebtoken';
import User from './models/User';
import { createLogger, correlationMiddleware, ShutdownManager, Schemas, validate } from '@nexus/common';

dotenv.config();

const logger = createLogger('auth-service');
const app = express();
const PORT = process.env.PORT || 3005;

app.use(express.json());
app.use(cors());
app.use(correlationMiddleware);

// Health Check
app.get('/health', (req, res) => res.json({ status: 'Auth Service is healthy' }));

// Register (With Zod Validation)
app.post('/register', validate(Schemas.auth.register), async (req, res) => {
  try {
    const { email, password } = req.body;
    const user = new User({ email, password });
    await user.save();
    logger.info(`👤 New user registered: ${email}`);
    res.json({ message: 'User registered successfully' });
  } catch (err) {
    logger.error(`Registration error: ${(err as Error).message}`);
    res.status(400).json({ error: (err as Error).message });
  }
});

// Login (With Zod Validation)
app.post('/login', validate(Schemas.auth.login), async (req, res) => {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({ email });
    if (!user || !(await user.comparePassword(password))) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }
    const token = jwt.sign({ id: user._id, email: user.email }, process.env.JWT_SECRET!, { expiresIn: '1h' });
    logger.info(`🔑 User logged in: ${email}`);
    res.json({ token });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// Verify Token
app.post('/verify', async (req, res) => {
  const { token } = req.body;
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET!);
    res.json({ valid: true, user: decoded });
  } catch (err) {
    res.json({ valid: false });
  }
});

const start = async () => {
  try {
    await mongoose.connect(process.env.MONGO_URI!);
    logger.info('🍃 Auth Service connected to MongoDB');

    const server = app.listen(PORT, () => {
      logger.info(`🚀 Auth Service running on http://localhost:${PORT}`);
    });

    // --- Graceful Shutdown Registration ---
    ShutdownManager.register('HTTP Server', async () => {
        return new Promise((resolve) => server.close(() => resolve()));
    });
    ShutdownManager.register('MongoDB', async () => {
        await mongoose.connection.close();
    });
    ShutdownManager.listen(logger);

  } catch (err) {
    logger.error(`Failed to start Auth service: ${(err as Error).message}`);
  }
};

start();

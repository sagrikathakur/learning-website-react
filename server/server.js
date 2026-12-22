import express from 'express';
import cors from 'cors';
import 'dotenv/config';
import { clerkMiddleware } from '@clerk/express';
import connectDB from './configs/postgres.js';
import connectCloudinary from './configs/cloudinary.js';
import educatorRouter from './routes/educatorRoutes.js';
import courseRouter from './routes/courseRoutes.js';
import userRouter from './routes/userRoutes.js';
import { clerkWebhooks, stripeWebhooks } from './controllers/webhooks.js';

// Initialize Express
const app = express();

// Connect external services
await connectDB();
await connectCloudinary();

// CORS middleware
app.use(
  cors({
    origin: process.env.CLIENT_URL || true,
    credentials: true,
  })
);

// Webhooks MUST use raw body parsing before express.json() and clerkMiddleware()
app.post('/clerk', express.raw({ type: 'application/json' }), clerkWebhooks);
app.post('/stripe', express.raw({ type: 'application/json' }), stripeWebhooks);

// Global middleware
app.use(express.json());
app.use(clerkMiddleware());

// Health check
app.get('/', (req, res) => {
  res.send('API Working');
});

// API routes
app.use('/api/educator', educatorRouter);
app.use('/api/course', courseRouter);
app.use('/api/user', userRouter);

// Error handling middleware (handles multer errors, invalid JSON, etc.)
app.use((err, req, res, next) => {
  console.error(err.message);
  res.status(err.status || 400).json({ success: false, message: err.message });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});

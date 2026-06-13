import { Router } from 'express';
import authRoutes from './auth.routes';
import tableRoutes from './table.routes';
import bookingRoutes from './booking.routes';
import paymentRoutes from './payment.routes';
import memberRoutes from './member.routes';
import reviewRoutes from './review.routes';
import adminRoutes from './admin.routes';
import leaderboardRoutes from './leaderboard.routes';

const router = Router();

router.use('/auth', authRoutes);
router.use('/tables', tableRoutes);
router.use('/bookings', bookingRoutes);
router.use('/payments', paymentRoutes);
router.use('/members', memberRoutes);
router.use('/reviews', reviewRoutes);
router.use('/admin', adminRoutes);
router.use('/leaderboard', leaderboardRoutes);

export default router;

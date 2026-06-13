import { Router } from 'express';
import {
  getDashboardStats,
  getAnalytics,
  getAdminBookings,
} from '../controllers/admin.controller';
import { authenticate, authorize } from '../middleware/auth';

const router = Router();

router.use(authenticate, authorize('ADMIN'));

router.get('/stats', getDashboardStats);
router.get('/analytics', getAnalytics);
router.get('/bookings', getAdminBookings);

export default router;

import { Router } from 'express';
import {
  createOrder,
  verifyPayment,
  getPaymentByBooking,
  recordCashPayment,
} from '../controllers/payment.controller';
import { authenticate, authorize } from '../middleware/auth';

const router = Router();

router.post('/create-order', authenticate, createOrder);
router.post('/verify', authenticate, verifyPayment);
router.post('/cash', authenticate, authorize('ADMIN'), recordCashPayment);
router.get('/booking/:bookingId', authenticate, getPaymentByBooking);

export default router;

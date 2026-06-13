import { Router } from 'express';
import {
  getUserBookings,
  getAllBookings,
  getBookingById,
  createBooking,
  cancelBooking,
  confirmBooking,
  completeBooking,
  getSlots,
} from '../controllers/booking.controller';
import { authenticate, authorize } from '../middleware/auth';
import { bookingLimiter } from '../middleware/rateLimiter';

const router = Router();

// Slot availability (public)
router.get('/slots', getSlots);

// Admin: all bookings
router.get('/all', authenticate, authorize('ADMIN'), getAllBookings);

// Auth: user's bookings
router.get('/', authenticate, getUserBookings);

// Get single booking (auth — owns it or admin)
router.get('/:id', authenticate, getBookingById);

// Create booking (auth)
router.post('/', authenticate, bookingLimiter, createBooking);

// Cancel booking (auth — owns it or admin)
router.put('/:id/cancel', authenticate, cancelBooking);

// Admin actions
router.put('/:id/confirm', authenticate, authorize('ADMIN'), confirmBooking);
router.put('/:id/complete', authenticate, authorize('ADMIN'), completeBooking);

export default router;

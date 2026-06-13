import { Router } from 'express';
import {
  getAllReviews,
  createReview,
  deleteReview,
} from '../controllers/review.controller';
import { authenticate, authorize } from '../middleware/auth';

const router = Router();

router.get('/', getAllReviews);
router.post('/', authenticate, createReview);
router.delete('/:id', authenticate, authorize('ADMIN'), deleteReview);

export default router;

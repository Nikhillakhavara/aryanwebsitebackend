import { Router } from 'express';
import {
  getLeaderboard,
  getProfile,
  upgradePlan,
  getAllMembers,
} from '../controllers/member.controller';
import { authenticate, authorize } from '../middleware/auth';

const router = Router();

// Public leaderboard
router.get('/leaderboard', getLeaderboard);

// Auth: own profile
router.get('/profile', authenticate, getProfile);

// Admin routes
router.put('/upgrade-plan', authenticate, authorize('ADMIN'), upgradePlan);
router.get('/all', authenticate, authorize('ADMIN'), getAllMembers);

export default router;

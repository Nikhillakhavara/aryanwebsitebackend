import { Router } from 'express';
import { getLeaderboard } from '../controllers/member.controller';

const router = Router();

// Public endpoint – mirrors /members/leaderboard
router.get('/', getLeaderboard);

export default router;

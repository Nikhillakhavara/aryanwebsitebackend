import { Request, Response, NextFunction } from 'express';
import prisma from '../utils/prisma';
import { AppError } from '../middleware/errorHandler';
import { AuthRequest } from '../middleware/auth';

// Demo leaderboard data for offline mode
const DEMO_LEADERBOARD = [
  { rank: 1, user: { name: 'Arjun Sharma', email: 'arjun@example.com' }, hoursPlayed: 48.5, gamesPlayed: 24 },
  { rank: 2, user: { name: 'Priya Patel', email: 'priya@example.com' }, hoursPlayed: 32.0, gamesPlayed: 16 },
  { rank: 3, user: { name: 'Rahul Mehta', email: 'rahul@example.com' }, hoursPlayed: 18.5, gamesPlayed: 10 },
];

// GET /api/v1/members/leaderboard
export const getLeaderboard = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { month, year } = req.query as any;
    const now = new Date();
    const m = month ? parseInt(month) : now.getMonth() + 1;
    const y = year ? parseInt(year) : now.getFullYear();

    let leaderboard;
    try {
      leaderboard = await prisma.leaderboard.findMany({
        where: { month: m, year: y },
        include: {
          user: { select: { id: true, name: true, email: true, membershipPlan: true, totalHoursPlayed: true } },
        },
        orderBy: [{ hoursPlayed: 'desc' }, { gamesPlayed: 'desc' }],
        take: 20,
      });

      // Re-rank based on sorted results
      leaderboard = leaderboard.map((entry, index) => ({ ...entry, rank: index + 1 }));
    } catch {
      leaderboard = DEMO_LEADERBOARD;
    }

    res.json({ success: true, data: { leaderboard, month: m, year: y } });
  } catch (err) {
    next(err);
  }
};

// GET /api/v1/members/profile
export const getProfile = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;

    let user;
    try {
      user = await prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          role: true,
          membershipPlan: true,
          totalHoursPlayed: true,
          createdAt: true,
          memberships: {
            where: { isActive: true },
            orderBy: { createdAt: 'desc' },
            take: 1,
          },
          _count: {
            select: {
              bookings: true,
              reviews: true,
            },
          },
        },
      });
    } catch {
      user = req.user;
    }

    if (!user) throw new AppError('User not found', 404);

    // Get this month's leaderboard entry
    const now = new Date();
    let leaderboardEntry;
    try {
      leaderboardEntry = await prisma.leaderboard.findFirst({
        where: { userId, month: now.getMonth() + 1, year: now.getFullYear() },
      });
    } catch { /* ignore */ }

    res.json({ success: true, data: { user, leaderboardEntry } });
  } catch (err) {
    next(err);
  }
};

// PUT /api/v1/members/upgrade-plan (admin)
export const upgradePlan = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { userId, plan } = req.body;

    const validPlans = ['NONE', 'BRONZE', 'SILVER', 'GOLD'];
    if (!userId || !plan || !validPlans.includes(plan)) {
      throw new AppError(`plan must be one of: ${validPlans.join(', ')}`, 400);
    }

    const discountMap: Record<string, number> = { NONE: 0, BRONZE: 5, SILVER: 10, GOLD: 20 };

    // Deactivate existing memberships
    await prisma.membership.updateMany({
      where: { userId, isActive: true },
      data: { isActive: false },
    });

    const now = new Date();
    const endDate = new Date(now);
    endDate.setFullYear(endDate.getFullYear() + 1);

    let membership;
    if (plan !== 'NONE') {
      membership = await prisma.membership.create({
        data: {
          userId,
          plan,
          discount: discountMap[plan],
          startDate: now,
          endDate,
          isActive: true,
        },
      });
    }

    const user = await prisma.user.update({
      where: { id: userId },
      data: { membershipPlan: plan },
      select: { id: true, name: true, email: true, membershipPlan: true },
    });

    res.json({
      success: true,
      message: `Membership upgraded to ${plan}`,
      data: { user, membership },
    });
  } catch (err) {
    next(err);
  }
};

// GET /api/v1/members/all (admin)
export const getAllMembers = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { plan, role, search, page = '1', limit = '20' } = req.query as any;

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const where: any = {};
    if (plan) where.membershipPlan = plan;
    if (role) where.role = role;
    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
        { phone: { contains: search, mode: 'insensitive' } },
      ];
    }

    let users: any[] = [];
    let total = 0;
    try {
      [users, total] = await Promise.all([
        prisma.user.findMany({
          where,
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
            role: true,
            membershipPlan: true,
            totalHoursPlayed: true,
            createdAt: true,
            _count: { select: { bookings: true } },
          },
          orderBy: { createdAt: 'desc' },
          skip,
          take: parseInt(limit),
        }),
        prisma.user.count({ where }),
      ]);
    } catch {
      users = [];
      total = 0;
    }

    res.json({
      success: true,
      data: {
        users,
        pagination: {
          total,
          page: parseInt(page),
          limit: parseInt(limit),
          pages: Math.ceil(total / parseInt(limit)),
        },
      },
    });
  } catch (err) {
    next(err);
  }
};

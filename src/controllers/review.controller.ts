import { Request, Response, NextFunction } from 'express';
import prisma from '../utils/prisma';
import { AppError } from '../middleware/errorHandler';
import { AuthRequest } from '../middleware/auth';

// Demo reviews for offline mode
const DEMO_REVIEWS = [
  {
    id: 'r1',
    rating: 5,
    comment: 'Absolutely love the atmosphere here! The tables are in perfect condition.',
    createdAt: new Date(Date.now() - 5 * 86400000).toISOString(),
    user: { name: 'Arjun Sharma', membershipPlan: 'GOLD' },
  },
  {
    id: 'r2',
    rating: 5,
    comment: 'Best billiards club in the city! The TITAN snooker table is world-class.',
    createdAt: new Date(Date.now() - 4 * 86400000).toISOString(),
    user: { name: 'Priya Patel', membershipPlan: 'SILVER' },
  },
  {
    id: 'r3',
    rating: 4,
    comment: 'Great place for an evening game. Clean environment and well-maintained equipment.',
    createdAt: new Date(Date.now() - 3 * 86400000).toISOString(),
    user: { name: 'Rahul Mehta', membershipPlan: 'BRONZE' },
  },
  {
    id: 'r4',
    rating: 5,
    comment: 'Proud to be part of Billiards Club 08! We strive to give the best experience.',
    createdAt: new Date(Date.now() - 2 * 86400000).toISOString(),
    user: { name: 'Admin', membershipPlan: 'GOLD' },
  },
  {
    id: 'r5',
    rating: 5,
    comment: 'Been a member for 3 months and every visit is a delight.',
    createdAt: new Date(Date.now() - 1 * 86400000).toISOString(),
    user: { name: 'Arjun Sharma', membershipPlan: 'GOLD' },
  },
];

// GET /api/v1/reviews
export const getAllReviews = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { page = '1', limit = '20', minRating } = req.query as any;
    const skip = (parseInt(page) - 1) * parseInt(limit);

    const where: any = {};
    if (minRating) where.rating = { gte: parseInt(minRating) };

    let reviews, total, avgRating;
    try {
      [reviews, total] = await Promise.all([
        prisma.review.findMany({
          where,
          include: {
            user: { select: { id: true, name: true, membershipPlan: true } },
          },
          orderBy: { createdAt: 'desc' },
          skip,
          take: parseInt(limit),
        }),
        prisma.review.count({ where }),
      ]);

      const agg = await prisma.review.aggregate({
        _avg: { rating: true },
        _count: true,
      });
      avgRating = agg._avg.rating || 0;
    } catch {
      reviews = DEMO_REVIEWS;
      total = DEMO_REVIEWS.length;
      avgRating = 4.8;
    }

    res.json({
      success: true,
      data: {
        reviews,
        avgRating: Math.round((avgRating || 0) * 10) / 10,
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

// POST /api/v1/reviews (auth)
export const createReview = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { rating, comment } = req.body;

    if (!rating || rating < 1 || rating > 5) {
      throw new AppError('Rating must be between 1 and 5', 400);
    }

    let review;
    try {
      review = await prisma.review.create({
        data: { userId, rating: parseInt(rating), comment },
        include: {
          user: { select: { id: true, name: true, membershipPlan: true } },
        },
      });
    } catch (dbErr) {
      throw new AppError('Database unavailable', 503);
    }

    res.status(201).json({
      success: true,
      message: 'Review submitted successfully',
      data: { review },
    });
  } catch (err) {
    next(err);
  }
};

// DELETE /api/v1/reviews/:id (admin)
export const deleteReview = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { id } = req.params;

    try {
      await prisma.review.delete({ where: { id } });
    } catch (dbErr: any) {
      if (dbErr?.code === 'P2025') throw new AppError('Review not found', 404);
      throw dbErr;
    }

    res.json({ success: true, message: 'Review deleted' });
  } catch (err) {
    next(err);
  }
};

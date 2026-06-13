import { Request, Response, NextFunction } from 'express';
import prisma from '../utils/prisma';
import { AppError } from '../middleware/errorHandler';
import { AuthRequest } from '../middleware/auth';
import { subDays, startOfDay, endOfDay, format, eachDayOfInterval } from 'date-fns';

// Demo stats for offline mode
const DEMO_STATS = {
  totalBookings: 142,
  todayRevenue: 2850,
  totalRevenue: 184500,
  activeMembers: 87,
  tablesInUse: 3,
  peakHours: ['18:00', '19:00', '20:00'],
  pendingBookings: 8,
  completedBookings: 134,
  cancelledBookings: 6,
  totalTables: 8,
  availableTables: 5,
};

// GET /api/v1/admin/stats
export const getDashboardStats = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    let stats;
    try {
      const now = new Date();
      const todayStart = startOfDay(now);
      const todayEnd = endOfDay(now);

      const [
        totalBookings,
        todayBookings,
        pendingBookings,
        completedBookings,
        cancelledBookings,
        activeMembers,
        tablesInUse,
        totalTables,
        availableTables,
        todayRevenue,
        totalRevenue,
      ] = await Promise.all([
        prisma.booking.count(),
        prisma.booking.count({ where: { createdAt: { gte: todayStart, lte: todayEnd } } }),
        prisma.booking.count({ where: { status: 'PENDING' } }),
        prisma.booking.count({ where: { status: 'COMPLETED' } }),
        prisma.booking.count({ where: { status: 'CANCELLED' } }),
        prisma.user.count({ where: { membershipPlan: { not: 'NONE' } } }),
        prisma.table.count({ where: { status: { in: ['OCCUPIED', 'RESERVED'] } } }),
        prisma.table.count(),
        prisma.table.count({ where: { status: 'AVAILABLE' } }),
        prisma.booking.aggregate({
          _sum: { totalAmount: true },
          where: {
            date: { gte: todayStart, lte: todayEnd },
            paymentStatus: 'PAID',
          },
        }),
        prisma.booking.aggregate({
          _sum: { totalAmount: true },
          where: { paymentStatus: 'PAID' },
        }),
      ]);

      // Calculate peak hours from today's bookings
      const todayAllBookings = await prisma.booking.findMany({
        where: { date: { gte: todayStart, lte: todayEnd } },
        select: { startTime: true },
      });

      const hourCounts: Record<string, number> = {};
      for (const b of todayAllBookings) {
        const h = b.startTime.split(':')[0];
        hourCounts[`${h}:00`] = (hourCounts[`${h}:00`] || 0) + 1;
      }
      const peakHours = Object.entries(hourCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([h]) => h);

      stats = {
        totalBookings,
        todayBookings,
        todayRevenue: todayRevenue._sum.totalAmount || 0,
        totalRevenue: totalRevenue._sum.totalAmount || 0,
        activeMembers,
        tablesInUse,
        totalTables,
        availableTables,
        pendingBookings,
        completedBookings,
        cancelledBookings,
        peakHours: peakHours.length ? peakHours : ['18:00', '19:00', '20:00'],
      };
    } catch {
      stats = DEMO_STATS;
    }

    res.json({ success: true, data: { stats } });
  } catch (err) {
    next(err);
  }
};

// GET /api/v1/admin/analytics
export const getAnalytics = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { period = '7d' } = req.query as any;

    let days = 7;
    if (period === '30d') days = 30;
    if (period === '90d') days = 90;

    const endDate = new Date();
    const startDate = subDays(endDate, days - 1);

    let revenueByDay: any[] = [];
    let bookingsByDay: any[] = [];
    let revenueByTableType: any[] = [];
    let bookingsByStatus: any[] = [];

    try {
      // Revenue per day
      const dateRange = eachDayOfInterval({ start: startDate, end: endDate });
      revenueByDay = await Promise.all(
        dateRange.map(async (date) => {
          const dayStart = startOfDay(date);
          const dayEnd = endOfDay(date);
          const result = await prisma.booking.aggregate({
            _sum: { totalAmount: true },
            _count: true,
            where: { date: { gte: dayStart, lte: dayEnd }, paymentStatus: 'PAID' },
          });
          return {
            date: format(date, 'yyyy-MM-dd'),
            revenue: result._sum.totalAmount || 0,
            bookings: result._count,
          };
        })
      );

      // Revenue by table type
      const poolRevenue = await prisma.booking.aggregate({
        _sum: { totalAmount: true },
        where: {
          paymentStatus: 'PAID',
          table: { type: 'POOL' },
          date: { gte: startDate },
        },
      });
      const snookerRevenue = await prisma.booking.aggregate({
        _sum: { totalAmount: true },
        where: {
          paymentStatus: 'PAID',
          table: { type: 'SNOOKER' },
          date: { gte: startDate },
        },
      });

      revenueByTableType = [
        { type: 'Pool', revenue: poolRevenue._sum.totalAmount || 0 },
        { type: 'Snooker', revenue: snookerRevenue._sum.totalAmount || 0 },
      ];

      // Bookings by status
      const [pending, confirmed, completed, cancelled] = await Promise.all([
        prisma.booking.count({ where: { status: 'PENDING', date: { gte: startDate } } }),
        prisma.booking.count({ where: { status: 'CONFIRMED', date: { gte: startDate } } }),
        prisma.booking.count({ where: { status: 'COMPLETED', date: { gte: startDate } } }),
        prisma.booking.count({ where: { status: 'CANCELLED', date: { gte: startDate } } }),
      ]);

      bookingsByStatus = [
        { status: 'Pending', count: pending },
        { status: 'Confirmed', count: confirmed },
        { status: 'Completed', count: completed },
        { status: 'Cancelled', count: cancelled },
      ];
    } catch {
      // Demo analytics data
      revenueByDay = Array.from({ length: days }, (_, i) => ({
        date: format(subDays(endDate, days - 1 - i), 'yyyy-MM-dd'),
        revenue: Math.floor(Math.random() * 5000) + 1000,
        bookings: Math.floor(Math.random() * 10) + 2,
      }));
      revenueByTableType = [
        { type: 'Pool', revenue: 45000 },
        { type: 'Snooker', revenue: 32000 },
      ];
      bookingsByStatus = [
        { status: 'Pending', count: 8 },
        { status: 'Confirmed', count: 15 },
        { status: 'Completed', count: 110 },
        { status: 'Cancelled', count: 9 },
      ];
    }

    res.json({
      success: true,
      data: {
        period,
        revenueByDay,
        revenueByTableType,
        bookingsByStatus,
      },
    });
  } catch (err) {
    next(err);
  }
};

// GET /api/v1/admin/bookings
export const getAdminBookings = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { status, date, tableId, search, page = '1', limit = '20' } = req.query as any;

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const where: any = {};

    if (status) where.status = status;
    if (tableId) where.tableId = tableId;
    if (date) {
      const d = new Date(date);
      where.date = {
        gte: startOfDay(d),
        lte: endOfDay(d),
      };
    }
    if (search) {
      where.OR = [
        { bookingId: { contains: search, mode: 'insensitive' } },
        { user: { name: { contains: search, mode: 'insensitive' } } },
        { user: { email: { contains: search, mode: 'insensitive' } } },
        { table: { name: { contains: search, mode: 'insensitive' } } },
      ];
    }

    let bookings: any[] = [];
    let total = 0;
    try {
      [bookings, total] = await Promise.all([
        prisma.booking.findMany({
          where,
          include: {
            user: { select: { id: true, name: true, email: true, phone: true, membershipPlan: true } },
            table: { select: { id: true, name: true, type: true, ratePerHour: true } },
            payments: true,
          },
          orderBy: { createdAt: 'desc' },
          skip,
          take: parseInt(limit),
        }),
        prisma.booking.count({ where }),
      ]);
    } catch {
      bookings = [];
      total = 0;
    }

    res.json({
      success: true,
      data: {
        bookings,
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

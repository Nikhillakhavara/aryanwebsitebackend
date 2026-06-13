import { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import prisma from '../utils/prisma';
import { AppError } from '../middleware/errorHandler';
import { AuthRequest } from '../middleware/auth';
import { getIO } from '../utils/socket';

const MEMBERSHIP_DISCOUNTS: Record<string, number> = {
  NONE: 0,
  BRONZE: 5,
  SILVER: 10,
  GOLD: 20,
};

// Demo bookings for offline mode
const DEMO_BOOKINGS = [
  {
    id: 'b1',
    bookingId: 'BC08-DEMO0001',
    userId: 'demo-user-001',
    tableId: 't1',
    date: new Date().toISOString(),
    startTime: '14:00',
    endTime: '16:00',
    durationHours: 2,
    totalAmount: 240,
    status: 'COMPLETED',
    paymentStatus: 'PAID',
    table: { name: 'NYR', type: 'POOL' },
  },
];

// GET /api/v1/bookings (user's own)
export const getUserBookings = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { status, page = '1', limit = '10' } = req.query as any;

    const skip = (parseInt(page) - 1) * parseInt(limit);

    let bookings, total;
    try {
      [bookings, total] = await Promise.all([
        prisma.booking.findMany({
          where: {
            userId,
            ...(status && { status }),
          },
          include: {
            table: { select: { id: true, name: true, type: true, ratePerHour: true } },
            payments: true,
          },
          orderBy: { createdAt: 'desc' },
          skip,
          take: parseInt(limit),
        }),
        prisma.booking.count({ where: { userId, ...(status && { status }) } }),
      ]);
    } catch {
      bookings = DEMO_BOOKINGS.filter((b) => b.userId === userId);
      total = bookings.length;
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

// GET /api/v1/bookings/all (admin)
export const getAllBookings = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { status, date, tableId, userId, page = '1', limit = '20', search } = req.query as any;

    const skip = (parseInt(page) - 1) * parseInt(limit);

    const where: any = {};
    if (status) where.status = status;
    if (tableId) where.tableId = tableId;
    if (userId) where.userId = userId;
    if (date) {
      const d = new Date(date);
      where.date = {
        gte: new Date(d.setHours(0, 0, 0, 0)),
        lt: new Date(d.setHours(23, 59, 59, 999)),
      };
    }
    if (search) {
      where.OR = [
        { bookingId: { contains: search, mode: 'insensitive' } },
        { user: { name: { contains: search, mode: 'insensitive' } } },
        { user: { email: { contains: search, mode: 'insensitive' } } },
      ];
    }

    let bookings, total;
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
      bookings = DEMO_BOOKINGS;
      total = bookings.length;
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

// GET /api/v1/bookings/:id
export const getBookingById = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { id } = req.params;

    let booking;
    try {
      booking = await prisma.booking.findFirst({
        where: {
          OR: [{ id }, { bookingId: id }],
        },
        include: {
          user: { select: { id: true, name: true, email: true, phone: true } },
          table: true,
          payments: true,
        },
      });
    } catch {
      booking = DEMO_BOOKINGS.find((b) => b.id === id || b.bookingId === id);
    }

    if (!booking) throw new AppError('Booking not found', 404);

    // Non-admin can only see their own booking
    if (req.user?.role !== 'ADMIN' && (booking as any).userId !== req.user?.id) {
      throw new AppError('Access denied', 403);
    }

    res.json({ success: true, data: { booking } });
  } catch (err) {
    next(err);
  }
};

// POST /api/v1/bookings (create)
export const createBooking = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { tableId, date, startTime, endTime, notes } = req.body;

    if (!tableId || !date || !startTime || !endTime) {
      throw new AppError('tableId, date, startTime, and endTime are required', 400);
    }

    // Parse duration
    const [startH, startM] = startTime.split(':').map(Number);
    const [endH, endM] = endTime.split(':').map(Number);
    const durationHours = (endH * 60 + endM - (startH * 60 + startM)) / 60;

    if (durationHours <= 0) throw new AppError('End time must be after start time', 400);
    if (durationHours > 8) throw new AppError('Maximum booking duration is 8 hours', 400);

    const bookingDate = new Date(date);
    bookingDate.setHours(0, 0, 0, 0);

    let table, user, conflict;
    try {
      // Get table
      table = await prisma.table.findUnique({ where: { id: tableId } });
      if (!table) throw new AppError('Table not found', 404);
      if (table.status === 'MAINTENANCE') throw new AppError('Table is under maintenance', 400);

      // Get user membership for discount
      user = await prisma.user.findUnique({
        where: { id: userId },
        select: { membershipPlan: true },
      });

      // Check for conflicts
      conflict = await prisma.booking.findFirst({
        where: {
          tableId,
          date: bookingDate,
          status: { in: ['CONFIRMED', 'PENDING'] },
          OR: [
            { startTime: { lt: endTime }, endTime: { gt: startTime } },
          ],
        },
      });

      if (conflict) throw new AppError('This time slot is already booked', 409);
    } catch (dbErr: any) {
      if (dbErr instanceof AppError) throw dbErr;
      throw new AppError('Database unavailable', 503);
    }

    // Calculate amount with membership discount
    const plan = user?.membershipPlan || 'NONE';
    const discount = MEMBERSHIP_DISCOUNTS[plan] || 0;
    const baseAmount = table.ratePerHour * durationHours;
    const totalAmount = baseAmount * (1 - discount / 100);

    const bookingId = `BC08-${uuidv4().substring(0, 8).toUpperCase()}`;

    const booking = await prisma.booking.create({
      data: {
        bookingId,
        userId,
        tableId,
        date: bookingDate,
        startTime,
        endTime,
        durationHours,
        totalAmount,
        notes,
        status: 'PENDING',
        paymentStatus: 'PENDING',
      },
      include: {
        table: { select: { id: true, name: true, type: true, ratePerHour: true } },
        user: { select: { id: true, name: true, email: true } },
      },
    });

    // Emit socket event
    try {
      const io = getIO();
      io.emit('booking:created', { booking });
    } catch { /* socket not initialized */ }

    res.status(201).json({
      success: true,
      message: 'Booking created successfully',
      data: {
        booking,
        discountApplied: discount,
        baseAmount,
        totalAmount,
      },
    });
  } catch (err) {
    next(err);
  }
};

// PUT /api/v1/bookings/:id/cancel
export const cancelBooking = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { id } = req.params;
    const userId = req.user!.id;

    let booking;
    try {
      booking = await prisma.booking.findFirst({
        where: { OR: [{ id }, { bookingId: id }] },
      });
    } catch {
      throw new AppError('Database unavailable', 503);
    }

    if (!booking) throw new AppError('Booking not found', 404);

    if (req.user?.role !== 'ADMIN' && booking.userId !== userId) {
      throw new AppError('Access denied', 403);
    }

    if (['CANCELLED', 'COMPLETED'].includes(booking.status)) {
      throw new AppError(`Booking is already ${booking.status.toLowerCase()}`, 400);
    }

    const updated = await prisma.booking.update({
      where: { id: booking.id },
      data: { status: 'CANCELLED', paymentStatus: booking.paymentStatus === 'PAID' ? 'REFUNDED' : booking.paymentStatus },
    });

    // If table was occupied by this booking, free it
    try {
      const io = getIO();
      io.emit('booking:cancelled', { bookingId: booking.id });
    } catch { /* socket not initialized */ }

    res.json({ success: true, message: 'Booking cancelled', data: { booking: updated } });
  } catch (err) {
    next(err);
  }
};

// PUT /api/v1/bookings/:id/confirm (admin)
export const confirmBooking = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { id } = req.params;

    const booking = await prisma.booking.update({
      where: { id },
      data: { status: 'CONFIRMED' },
      include: { table: true, user: true },
    });

    // Update table status to RESERVED
    await prisma.table.update({ where: { id: booking.tableId }, data: { status: 'RESERVED' } });

    try {
      const io = getIO();
      io.emit('booking:confirmed', { booking });
      io.emit('table:statusChanged', { tableId: booking.tableId, status: 'RESERVED' });
    } catch { /* socket not initialized */ }

    res.json({ success: true, message: 'Booking confirmed', data: { booking } });
  } catch (err) {
    next(err);
  }
};

// PUT /api/v1/bookings/:id/complete (admin)
export const completeBooking = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { id } = req.params;

    const booking = await prisma.booking.update({
      where: { id },
      data: { status: 'COMPLETED', paymentStatus: 'PAID' },
      include: { table: true, user: true },
    });

    // Update table back to AVAILABLE
    await prisma.table.update({ where: { id: booking.tableId }, data: { status: 'AVAILABLE' } });

    // Update user total hours
    await prisma.user.update({
      where: { id: booking.userId },
      data: { totalHoursPlayed: { increment: booking.durationHours } },
    });

    try {
      const io = getIO();
      io.emit('booking:completed', { booking });
      io.emit('table:statusChanged', { tableId: booking.tableId, status: 'AVAILABLE' });
    } catch { /* socket not initialized */ }

    res.json({ success: true, message: 'Booking completed', data: { booking } });
  } catch (err) {
    next(err);
  }
};

// GET /api/v1/bookings/slots?tableId=&date=
export const getSlots = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { tableId, date } = req.query as { tableId?: string; date?: string };

    if (!tableId || !date) throw new AppError('tableId and date are required', 400);

    const targetDate = new Date(date);
    if (isNaN(targetDate.getTime())) throw new AppError('Invalid date', 400);

    const openingHour = 10;
    const closingHour = 23;

    const slots: { startTime: string; endTime: string; available: boolean }[] = [];
    for (let h = openingHour; h < closingHour; h++) {
      slots.push({
        startTime: `${String(h).padStart(2, '0')}:00`,
        endTime: `${String(h + 1).padStart(2, '0')}:00`,
        available: true,
      });
    }

    try {
      const bookings = await prisma.booking.findMany({
        where: {
          tableId,
          date: {
            gte: new Date(new Date(date).setHours(0, 0, 0, 0)),
            lt: new Date(new Date(date).setHours(23, 59, 59, 999)),
          },
          status: { in: ['CONFIRMED', 'PENDING'] },
        },
        select: { startTime: true, endTime: true },
      });

      for (const b of bookings) {
        const bStart = parseInt(b.startTime.split(':')[0]);
        const bEnd = parseInt(b.endTime.split(':')[0]);
        for (const slot of slots) {
          const sStart = parseInt(slot.startTime.split(':')[0]);
          if (sStart >= bStart && sStart < bEnd) slot.available = false;
        }
      }
    } catch { /* DB offline – return all available */ }

    res.json({ success: true, data: { tableId, date, slots } });
  } catch (err) {
    next(err);
  }
};

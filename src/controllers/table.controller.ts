import { Request, Response, NextFunction } from 'express';
import prisma from '../utils/prisma';
import { AppError } from '../middleware/errorHandler';
import { AuthRequest } from '../middleware/auth';
import { getIO } from '../utils/socket';

// Demo tables for offline mode
const DEMO_TABLES = [
  { id: 't1', name: 'NYR', type: 'POOL', ratePerHour: 150, status: 'AVAILABLE', description: 'Premium American Pool table' },
  { id: 't2', name: 'ORION', type: 'POOL', ratePerHour: 150, status: 'AVAILABLE', description: 'High-performance Pool table' },
  { id: 't3', name: 'VELOCITY', type: 'POOL', ratePerHour: 150, status: 'OCCUPIED', description: 'Speed-oriented Pool table' },
  { id: 't4', name: 'SHADOW', type: 'POOL', ratePerHour: 150, status: 'AVAILABLE', description: 'Classic Pool table' },
  { id: 't5', name: 'NEXUS', type: 'POOL', ratePerHour: 150, status: 'AVAILABLE', description: 'Tournament-grade Pool table' },
  { id: 't6', name: 'TITAN', type: 'SNOOKER', ratePerHour: 250, status: 'AVAILABLE', description: 'Full-size Snooker table' },
  { id: 't7', name: 'ASGARD', type: 'SNOOKER', ratePerHour: 250, status: 'RESERVED', description: 'Championship Snooker table' },
  { id: 't8', name: 'ZEUS', type: 'SNOOKER', ratePerHour: 250, status: 'AVAILABLE', description: 'Elite Snooker table' },
];

// GET /api/v1/tables
export const getAllTables = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    let tables;
    try {
      tables = await prisma.table.findMany({
        orderBy: [{ type: 'asc' }, { name: 'asc' }],
        include: {
          _count: { select: { bookings: true } },
        },
      });
    } catch {
      tables = DEMO_TABLES;
    }

    res.json({ success: true, data: { tables } });
  } catch (err) {
    next(err);
  }
};

// GET /api/v1/tables/:id
export const getTableById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { id } = req.params;

    let table;
    try {
      table = await prisma.table.findUnique({
        where: { id },
        include: {
          bookings: {
            where: {
              date: { gte: new Date() },
              status: { in: ['CONFIRMED', 'PENDING'] },
            },
            orderBy: { date: 'asc' },
            take: 10,
          },
        },
      });
    } catch {
      table = DEMO_TABLES.find((t) => t.id === id);
    }

    if (!table) throw new AppError('Table not found', 404);

    res.json({ success: true, data: { table } });
  } catch (err) {
    next(err);
  }
};

// GET /api/v1/tables/:id/availability?date=YYYY-MM-DD
export const getTableAvailability = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { id } = req.params;
    const { date } = req.query as { date?: string };

    if (!date) throw new AppError('date query parameter is required (YYYY-MM-DD)', 400);

    const targetDate = new Date(date);
    if (isNaN(targetDate.getTime())) throw new AppError('Invalid date format', 400);

    const openingHour = 10;
    const closingHour = 23;
    const slotDuration = 1; // hours

    // Generate all possible slots
    const allSlots: { startTime: string; endTime: string; available: boolean }[] = [];
    for (let h = openingHour; h < closingHour; h++) {
      const start = `${String(h).padStart(2, '0')}:00`;
      const end = `${String(h + slotDuration).padStart(2, '0')}:00`;
      allSlots.push({ startTime: start, endTime: end, available: true });
    }

    try {
      const bookings = await prisma.booking.findMany({
        where: {
          tableId: id,
          date: {
            gte: new Date(targetDate.setHours(0, 0, 0, 0)),
            lt: new Date(targetDate.setHours(23, 59, 59, 999)),
          },
          status: { in: ['CONFIRMED', 'PENDING'] },
        },
        select: { startTime: true, endTime: true },
      });

      // Mark booked slots
      for (const booking of bookings) {
        const bookStart = parseInt(booking.startTime.split(':')[0]);
        const bookEnd = parseInt(booking.endTime.split(':')[0]);
        for (const slot of allSlots) {
          const slotStart = parseInt(slot.startTime.split(':')[0]);
          if (slotStart >= bookStart && slotStart < bookEnd) {
            slot.available = false;
          }
        }
      }
    } catch {
      // DB offline – return all slots available
    }

    res.json({
      success: true,
      data: {
        tableId: id,
        date,
        slots: allSlots,
      },
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/v1/tables (admin)
export const createTable = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { name, type, ratePerHour, description } = req.body;

    if (!name || !type || !ratePerHour) {
      throw new AppError('Name, type, and ratePerHour are required', 400);
    }

    const table = await prisma.table.create({
      data: { name, type, ratePerHour: parseFloat(ratePerHour), description },
    });

    res.status(201).json({ success: true, message: 'Table created', data: { table } });
  } catch (err) {
    next(err);
  }
};

// PUT /api/v1/tables/:id (admin)
export const updateTable = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { id } = req.params;
    const { name, type, ratePerHour, description, status } = req.body;

    const table = await prisma.table.update({
      where: { id },
      data: {
        ...(name && { name }),
        ...(type && { type }),
        ...(ratePerHour && { ratePerHour: parseFloat(ratePerHour) }),
        ...(description !== undefined && { description }),
        ...(status && { status }),
      },
    });

    // Emit socket event
    try {
      const io = getIO();
      io.emit('table:updated', { tableId: id, status: table.status, table });
    } catch { /* socket not initialized */ }

    res.json({ success: true, message: 'Table updated', data: { table } });
  } catch (err) {
    next(err);
  }
};

// DELETE /api/v1/tables/:id (admin)
export const deleteTable = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { id } = req.params;
    await prisma.table.delete({ where: { id } });
    res.json({ success: true, message: 'Table deleted' });
  } catch (err) {
    next(err);
  }
};

// PUT /api/v1/tables/:id/status (admin)
export const updateTableStatus = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    const validStatuses = ['AVAILABLE', 'OCCUPIED', 'RESERVED', 'MAINTENANCE'];
    if (!status || !validStatuses.includes(status)) {
      throw new AppError(`Status must be one of: ${validStatuses.join(', ')}`, 400);
    }

    let table;
    try {
      table = await prisma.table.update({
        where: { id },
        data: { status },
      });
    } catch (dbErr: any) {
      if (dbErr?.code === 'P2025') throw new AppError('Table not found', 404);
      throw dbErr;
    }

    // Emit real-time status change
    try {
      const io = getIO();
      io.emit('table:statusChanged', { tableId: id, status, table });
    } catch { /* socket not initialized */ }

    res.json({ success: true, message: 'Table status updated', data: { table } });
  } catch (err) {
    next(err);
  }
};

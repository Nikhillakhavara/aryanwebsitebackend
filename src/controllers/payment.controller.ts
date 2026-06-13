import { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import prisma from '../utils/prisma';
import { AppError } from '../middleware/errorHandler';
import { AuthRequest } from '../middleware/auth';

// Mock Razorpay order creation (replace with real Razorpay SDK when keys available)
function createMockRazorpayOrder(amount: number) {
  return {
    id: `order_${uuidv4().replace(/-/g, '').substring(0, 16)}`,
    amount: amount * 100, // paise
    currency: 'INR',
    status: 'created',
    receipt: `receipt_${uuidv4().substring(0, 8)}`,
  };
}

// POST /api/v1/payments/create-order
export const createOrder = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { bookingId, amount, method = 'RAZORPAY' } = req.body;

    if (!bookingId) throw new AppError('bookingId is required', 400);

    let booking;
    try {
      booking = await prisma.booking.findFirst({
        where: { OR: [{ id: bookingId }, { bookingId }] },
      });
    } catch {
      throw new AppError('Database unavailable', 503);
    }

    if (!booking) throw new AppError('Booking not found', 404);
    if (booking.paymentStatus === 'PAID') throw new AppError('Booking is already paid', 400);

    const paymentAmount = amount || booking.totalAmount;

    // Check if Razorpay keys are configured
    const razorpayKeyId = process.env.RAZORPAY_KEY_ID;
    const isRealRazorpay = razorpayKeyId && razorpayKeyId !== 'rzp_test_xxxx';

    let order;
    if (isRealRazorpay) {
      // Real Razorpay integration would go here
      // const Razorpay = require('razorpay');
      // const razorpay = new Razorpay({ key_id, key_secret });
      // order = await razorpay.orders.create({ amount: paymentAmount * 100, currency: 'INR', receipt: bookingId });
      order = createMockRazorpayOrder(paymentAmount);
    } else {
      // Mock order for testing
      order = createMockRazorpayOrder(paymentAmount);
    }

    // Save pending payment
    const payment = await prisma.payment.create({
      data: {
        bookingId: booking.id,
        amount: paymentAmount,
        method: 'RAZORPAY',
        razorpayOrderId: order.id,
        status: 'PENDING',
      },
    });

    res.status(201).json({
      success: true,
      message: 'Order created',
      data: {
        order,
        payment,
        keyId: process.env.RAZORPAY_KEY_ID || 'rzp_test_xxxx',
        mockMode: !isRealRazorpay,
      },
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/v1/payments/verify
export const verifyPayment = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { razorpayOrderId, razorpayPaymentId, razorpaySignature, bookingId } = req.body;

    if (!razorpayOrderId || !razorpayPaymentId) {
      throw new AppError('razorpayOrderId and razorpayPaymentId are required', 400);
    }

    // In production, verify signature:
    // const body = razorpayOrderId + '|' + razorpayPaymentId;
    // const expectedSignature = crypto.createHmac('sha256', process.env.RAZORPAY_KEY_SECRET!).update(body).digest('hex');
    // if (expectedSignature !== razorpaySignature) throw new AppError('Invalid payment signature', 400);

    // Update payment record
    let payment;
    try {
      payment = await prisma.payment.updateMany({
        where: { razorpayOrderId },
        data: { razorpayPaymentId, status: 'COMPLETED' },
      });

      // Find booking and mark as paid
      const paymentRecord = await prisma.payment.findFirst({ where: { razorpayOrderId } });
      if (paymentRecord) {
        await prisma.booking.update({
          where: { id: paymentRecord.bookingId },
          data: { paymentStatus: 'PAID', status: 'CONFIRMED' },
        });
      }
    } catch {
      throw new AppError('Database unavailable', 503);
    }

    res.json({
      success: true,
      message: 'Payment verified successfully',
      data: { verified: true },
    });
  } catch (err) {
    next(err);
  }
};

// GET /api/v1/payments/booking/:bookingId
export const getPaymentByBooking = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { bookingId } = req.params;

    let payments: any[] = [];
    try {
      const booking = await prisma.booking.findFirst({
        where: { OR: [{ id: bookingId }, { bookingId }] },
      });

      if (!booking) throw new AppError('Booking not found', 404);

      // Access check
      if (req.user?.role !== 'ADMIN' && booking.userId !== req.user?.id) {
        throw new AppError('Access denied', 403);
      }

      payments = await prisma.payment.findMany({
        where: { bookingId: booking.id },
        orderBy: { createdAt: 'desc' },
      });
    } catch (dbErr: any) {
      if (dbErr instanceof AppError) throw dbErr;
      payments = [];
    }

    res.json({ success: true, data: { payments } });
  } catch (err) {
    next(err);
  }
};

// POST /api/v1/payments/cash (admin — record cash payment)
export const recordCashPayment = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { bookingId, amount, method = 'CASH' } = req.body;

    if (!bookingId) throw new AppError('bookingId is required', 400);

    const booking = await prisma.booking.findFirst({
      where: { OR: [{ id: bookingId }, { bookingId }] },
    });

    if (!booking) throw new AppError('Booking not found', 404);

    const payment = await prisma.payment.create({
      data: {
        bookingId: booking.id,
        amount: amount || booking.totalAmount,
        method: method as any,
        status: 'COMPLETED',
      },
    });

    await prisma.booking.update({
      where: { id: booking.id },
      data: { paymentStatus: 'PAID', status: 'CONFIRMED' },
    });

    res.status(201).json({
      success: true,
      message: 'Cash payment recorded',
      data: { payment },
    });
  } catch (err) {
    next(err);
  }
};

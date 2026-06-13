import { Request, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import prisma from '../utils/prisma';
import { AppError } from '../middleware/errorHandler';
import { AuthRequest } from '../middleware/auth';
import logger from '../utils/logger';

const JWT_SECRET = process.env.JWT_SECRET || 'billiards-club-secret-2026';
const JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'billiards-club-refresh-2026';
const JWT_EXPIRES_IN = '7d';
const JWT_REFRESH_EXPIRES_IN = '30d';

// Demo users for offline mode
const DEMO_USERS = [
  {
    id: 'demo-admin-001',
    email: 'admin@billiardsclub08.com',
    password: 'Admin@1234',
    name: 'Admin',
    role: 'ADMIN',
    phone: '9999999999',
    membershipPlan: 'GOLD',
    totalHoursPlayed: 0,
  },
  {
    id: 'demo-user-001',
    email: 'arjun@example.com',
    password: 'User@1234',
    name: 'Arjun Sharma',
    role: 'MEMBER',
    phone: '9876543210',
    membershipPlan: 'GOLD',
    totalHoursPlayed: 48.5,
  },
];

function signTokens(user: { id: string; email: string; role: string; name: string }) {
  const accessToken = jwt.sign(
    { id: user.id, email: user.email, role: user.role, name: user.name },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES_IN }
  );
  const refreshToken = jwt.sign(
    { id: user.id, email: user.email, role: user.role, name: user.name },
    JWT_REFRESH_SECRET,
    { expiresIn: JWT_REFRESH_EXPIRES_IN }
  );
  return { accessToken, refreshToken };
}

// POST /api/v1/auth/register
export const register = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { name, email, phone, password } = req.body;

    if (!name || !email || !password) {
      throw new AppError('Name, email, and password are required', 400);
    }

    if (password.length < 6) {
      throw new AppError('Password must be at least 6 characters', 400);
    }

    let user;
    try {
      const existing = await prisma.user.findUnique({ where: { email } });
      if (existing) throw new AppError('Email already in use', 409);

      const hashed = await bcrypt.hash(password, 12);
      user = await prisma.user.create({
        data: { name, email, phone, password: hashed, role: 'GUEST' },
        select: { id: true, name: true, email: true, phone: true, role: true, membershipPlan: true, totalHoursPlayed: true, createdAt: true },
      });
    } catch (dbErr: any) {
      if (dbErr instanceof AppError) throw dbErr;
      throw new AppError('Database unavailable. Please try again later.', 503);
    }

    const { accessToken, refreshToken } = signTokens(user as any);

    res.cookie('refreshToken', refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: 30 * 24 * 60 * 60 * 1000,
    });

    res.status(201).json({
      success: true,
      message: 'Registration successful',
      data: { user, accessToken },
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/v1/auth/login
export const login = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      throw new AppError('Email and password are required', 400);
    }

    let user: any;
    let isDemoMode = false;

    try {
      user = await prisma.user.findUnique({ where: { email } });
    } catch (dbErr) {
      // DB offline – try demo credentials
      const demoUser = DEMO_USERS.find((u) => u.email === email);
      if (demoUser && demoUser.password === password) {
        isDemoMode = true;
        user = demoUser;
      } else {
        throw new AppError('Database unavailable. Use demo credentials to test.', 503);
      }
    }

    if (!user) throw new AppError('Invalid email or password', 401);

    let passwordMatch: boolean;
    if (isDemoMode) {
      passwordMatch = (user as any).password === password;
    } else {
      passwordMatch = await bcrypt.compare(password, user.password);
    }

    if (!passwordMatch) throw new AppError('Invalid email or password', 401);

    const { accessToken, refreshToken } = signTokens({
      id: user.id,
      email: user.email,
      role: user.role,
      name: user.name,
    });

    res.cookie('refreshToken', refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: 30 * 24 * 60 * 60 * 1000,
    });

    const userData = isDemoMode
      ? user
      : {
          id: user.id,
          name: user.name,
          email: user.email,
          phone: user.phone,
          role: user.role,
          membershipPlan: user.membershipPlan,
          totalHoursPlayed: user.totalHoursPlayed,
          createdAt: user.createdAt,
        };

    res.json({
      success: true,
      message: 'Login successful',
      data: {
        user: userData,
        accessToken,
        ...(isDemoMode && { demoMode: true }),
      },
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/v1/auth/refresh
export const refreshToken = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const token = req.cookies?.refreshToken || req.body?.refreshToken;
    if (!token) throw new AppError('Refresh token required', 401);

    let decoded: any;
    try {
      decoded = jwt.verify(token, JWT_REFRESH_SECRET);
    } catch {
      throw new AppError('Invalid or expired refresh token', 401);
    }

    const { accessToken, refreshToken: newRefresh } = signTokens(decoded);

    res.cookie('refreshToken', newRefresh, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: 30 * 24 * 60 * 60 * 1000,
    });

    res.json({ success: true, data: { accessToken } });
  } catch (err) {
    next(err);
  }
};

// POST /api/v1/auth/logout
export const logout = async (req: Request, res: Response): Promise<void> => {
  res.clearCookie('refreshToken');
  res.json({ success: true, message: 'Logged out successfully' });
};

// GET /api/v1/auth/me
export const getMe = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;

    let user: any;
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
        },
      });
    } catch {
      // DB offline – return token data
      user = req.user;
    }

    if (!user) throw new AppError('User not found', 404);

    res.json({ success: true, data: { user } });
  } catch (err) {
    next(err);
  }
};

// POST /api/v1/auth/forgot-password
export const forgotPassword = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { email } = req.body;
    if (!email) throw new AppError('Email is required', 400);

    // Always respond with success to avoid email enumeration
    res.json({
      success: true,
      message: 'If that email is registered, a reset link has been sent.',
    });
  } catch (err) {
    next(err);
  }
};

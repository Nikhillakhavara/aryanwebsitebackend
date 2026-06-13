import { PrismaClient, Role, MembershipPlan, TableType, TableStatus, BookingStatus, PaymentStatus } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { addDays, subDays, format } from 'date-fns';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Starting seed...');

  // Clean existing data
  await prisma.leaderboard.deleteMany();
  await prisma.review.deleteMany();
  await prisma.payment.deleteMany();
  await prisma.booking.deleteMany();
  await prisma.membership.deleteMany();
  await prisma.user.deleteMany();
  await prisma.table.deleteMany();

  // ── Admin User ──────────────────────────────────────────────
  const adminPassword = await bcrypt.hash('Admin@1234', 12);
  const admin = await prisma.user.create({
    data: {
      name: 'Admin',
      email: 'admin@billiardsclub08.com',
      phone: '9999999999',
      password: adminPassword,
      role: Role.ADMIN,
      membershipPlan: MembershipPlan.GOLD,
    },
  });
  console.log('✅ Admin user created');

  // ── Sample Members ───────────────────────────────────────────
  const user1Password = await bcrypt.hash('User@1234', 12);
  const user1 = await prisma.user.create({
    data: {
      name: 'Arjun Sharma',
      email: 'arjun@example.com',
      phone: '9876543210',
      password: user1Password,
      role: Role.MEMBER,
      membershipPlan: MembershipPlan.GOLD,
      totalHoursPlayed: 48.5,
    },
  });

  const user2 = await prisma.user.create({
    data: {
      name: 'Priya Patel',
      email: 'priya@example.com',
      phone: '9876543211',
      password: user1Password,
      role: Role.MEMBER,
      membershipPlan: MembershipPlan.SILVER,
      totalHoursPlayed: 32.0,
    },
  });

  const user3 = await prisma.user.create({
    data: {
      name: 'Rahul Mehta',
      email: 'rahul@example.com',
      phone: '9876543212',
      password: user1Password,
      role: Role.MEMBER,
      membershipPlan: MembershipPlan.BRONZE,
      totalHoursPlayed: 18.5,
    },
  });
  console.log('✅ Sample members created');

  // ── Tables ───────────────────────────────────────────────────
  const poolTables = await Promise.all([
    prisma.table.create({
      data: {
        name: 'NYR',
        type: TableType.POOL,
        ratePerHour: 150,
        status: TableStatus.AVAILABLE,
        description: 'Premium American Pool table with professional-grade felt',
      },
    }),
    prisma.table.create({
      data: {
        name: 'ORION',
        type: TableType.POOL,
        ratePerHour: 150,
        status: TableStatus.AVAILABLE,
        description: 'High-performance Pool table with crystal-clear pockets',
      },
    }),
    prisma.table.create({
      data: {
        name: 'VELOCITY',
        type: TableType.POOL,
        ratePerHour: 150,
        status: TableStatus.OCCUPIED,
        description: 'Speed-oriented Pool table for competitive play',
      },
    }),
    prisma.table.create({
      data: {
        name: 'SHADOW',
        type: TableType.POOL,
        ratePerHour: 150,
        status: TableStatus.AVAILABLE,
        description: 'Classic Pool table with modern lighting system',
      },
    }),
    prisma.table.create({
      data: {
        name: 'NEXUS',
        type: TableType.POOL,
        ratePerHour: 150,
        status: TableStatus.AVAILABLE,
        description: 'Tournament-grade Pool table with digital scoreboard',
      },
    }),
  ]);

  const snookerTables = await Promise.all([
    prisma.table.create({
      data: {
        name: 'TITAN',
        type: TableType.SNOOKER,
        ratePerHour: 250,
        status: TableStatus.AVAILABLE,
        description: 'Full-size Snooker table with professional-grade cushions',
      },
    }),
    prisma.table.create({
      data: {
        name: 'ASGARD',
        type: TableType.SNOOKER,
        ratePerHour: 250,
        status: TableStatus.RESERVED,
        description: 'Championship Snooker table with precision-balanced slate',
      },
    }),
    prisma.table.create({
      data: {
        name: 'ZEUS',
        type: TableType.SNOOKER,
        ratePerHour: 250,
        status: TableStatus.AVAILABLE,
        description: 'Elite Snooker table with tournament-specification setup',
      },
    }),
  ]);
  console.log('✅ Tables created (5 Pool + 3 Snooker)');

  // ── Memberships ──────────────────────────────────────────────
  const now = new Date();
  await prisma.membership.createMany({
    data: [
      {
        userId: user1.id,
        plan: MembershipPlan.GOLD,
        discount: 20,
        startDate: subDays(now, 30),
        endDate: addDays(now, 335),
        isActive: true,
      },
      {
        userId: user2.id,
        plan: MembershipPlan.SILVER,
        discount: 10,
        startDate: subDays(now, 15),
        endDate: addDays(now, 350),
        isActive: true,
      },
      {
        userId: user3.id,
        plan: MembershipPlan.BRONZE,
        discount: 5,
        startDate: subDays(now, 7),
        endDate: addDays(now, 358),
        isActive: true,
      },
    ],
  });
  console.log('✅ Memberships created');

  // ── Sample Bookings ──────────────────────────────────────────
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const booking1 = await prisma.booking.create({
    data: {
      bookingId: `BC08-${uuidv4().substring(0, 8).toUpperCase()}`,
      userId: user1.id,
      tableId: poolTables[0].id,
      date: subDays(today, 2),
      startTime: '14:00',
      endTime: '16:00',
      durationHours: 2,
      totalAmount: 240, // 150 * 2 * 0.8 (20% GOLD discount)
      status: BookingStatus.COMPLETED,
      paymentStatus: PaymentStatus.PAID,
      notes: 'Regular evening session',
    },
  });

  const booking2 = await prisma.booking.create({
    data: {
      bookingId: `BC08-${uuidv4().substring(0, 8).toUpperCase()}`,
      userId: user2.id,
      tableId: snookerTables[0].id,
      date: subDays(today, 1),
      startTime: '18:00',
      endTime: '20:00',
      durationHours: 2,
      totalAmount: 450, // 250 * 2 * 0.9 (10% SILVER discount)
      status: BookingStatus.COMPLETED,
      paymentStatus: PaymentStatus.PAID,
    },
  });

  const booking3 = await prisma.booking.create({
    data: {
      bookingId: `BC08-${uuidv4().substring(0, 8).toUpperCase()}`,
      userId: user3.id,
      tableId: poolTables[2].id,
      date: today,
      startTime: '10:00',
      endTime: '11:00',
      durationHours: 1,
      totalAmount: 142.5, // 150 * 1 * 0.95 (5% BRONZE discount)
      status: BookingStatus.CONFIRMED,
      paymentStatus: PaymentStatus.PAID,
    },
  });

  const booking4 = await prisma.booking.create({
    data: {
      bookingId: `BC08-${uuidv4().substring(0, 8).toUpperCase()}`,
      userId: user1.id,
      tableId: snookerTables[1].id,
      date: addDays(today, 1),
      startTime: '16:00',
      endTime: '18:00',
      durationHours: 2,
      totalAmount: 400,
      status: BookingStatus.CONFIRMED,
      paymentStatus: PaymentStatus.PAID,
    },
  });

  const booking5 = await prisma.booking.create({
    data: {
      bookingId: `BC08-${uuidv4().substring(0, 8).toUpperCase()}`,
      userId: user2.id,
      tableId: poolTables[3].id,
      date: addDays(today, 2),
      startTime: '20:00',
      endTime: '22:00',
      durationHours: 2,
      totalAmount: 270,
      status: BookingStatus.PENDING,
      paymentStatus: PaymentStatus.PENDING,
    },
  });
  console.log('✅ Sample bookings created');

  // ── Sample Payments ──────────────────────────────────────────
  await prisma.payment.createMany({
    data: [
      {
        bookingId: booking1.id,
        amount: 240,
        method: 'CASH',
        status: 'COMPLETED',
      },
      {
        bookingId: booking2.id,
        amount: 450,
        method: 'UPI',
        status: 'COMPLETED',
      },
      {
        bookingId: booking3.id,
        amount: 142.5,
        method: 'CARD',
        status: 'COMPLETED',
      },
      {
        bookingId: booking4.id,
        amount: 400,
        method: 'UPI',
        status: 'COMPLETED',
      },
    ],
  });
  console.log('✅ Sample payments created');

  // ── Sample Reviews ───────────────────────────────────────────
  await prisma.review.createMany({
    data: [
      {
        userId: user1.id,
        rating: 5,
        comment: 'Absolutely love the atmosphere here! The tables are in perfect condition and the staff is super friendly. NEXUS table is my personal favorite.',
        createdAt: subDays(now, 5),
      },
      {
        userId: user2.id,
        rating: 5,
        comment: 'Best billiards club in the city! The TITAN snooker table is world-class. The Gold membership is totally worth it.',
        createdAt: subDays(now, 4),
      },
      {
        userId: user3.id,
        rating: 4,
        comment: 'Great place for an evening game. Clean environment and well-maintained equipment. The booking system makes it very convenient.',
        createdAt: subDays(now, 3),
      },
      {
        userId: admin.id,
        rating: 5,
        comment: 'Proud to be part of Billiards Club 08! We strive to give the best experience to all our members.',
        createdAt: subDays(now, 2),
      },
      {
        userId: user1.id,
        rating: 5,
        comment: 'Been a member for 3 months and every visit is a delight. The ORION and SHADOW tables are superb for practice.',
        createdAt: subDays(now, 1),
      },
    ],
  });
  console.log('✅ Sample reviews created');

  // ── Leaderboard ──────────────────────────────────────────────
  const currentMonth = now.getMonth() + 1;
  const currentYear = now.getFullYear();

  await prisma.leaderboard.createMany({
    data: [
      {
        userId: user1.id,
        month: currentMonth,
        year: currentYear,
        hoursPlayed: 48.5,
        gamesPlayed: 24,
        rank: 1,
      },
      {
        userId: user2.id,
        month: currentMonth,
        year: currentYear,
        hoursPlayed: 32.0,
        gamesPlayed: 16,
        rank: 2,
      },
      {
        userId: user3.id,
        month: currentMonth,
        year: currentYear,
        hoursPlayed: 18.5,
        gamesPlayed: 10,
        rank: 3,
      },
    ],
  });
  console.log('✅ Leaderboard entries created');

  console.log('\n🎱 Seed completed successfully!');
  console.log('─────────────────────────────────────');
  console.log('Admin credentials:');
  console.log('  Email: admin@billiardsclub08.com');
  console.log('  Password: Admin@1234');
  console.log('─────────────────────────────────────');
}

main()
  .catch((e) => {
    console.error('❌ Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

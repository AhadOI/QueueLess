/**
 * =============================================================================
 * QueueLess — Development / Demo Seed Data
 * =============================================================================
 *
 * Idempotent seed script (`npm run db:seed`). Clears demo data if re-run or
 * populates a fresh database with:
 *   • 4 sample organisations (CityCare Clinic, Metro Bank, Central College
 *     Administration, QuickServe Service Centre)
 *   • Services, queues, counters, staff assignments
 *   • Sample customers & realistic active + 14-day historical tokens so
 *     dashboards, public displays and analytics charts work immediately.
 *
 * All demo accounts use the password:  DemoPassword123!
 * Clearly for local development & demonstration only.
 * =============================================================================
 */

import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient, type OrganisationType, type TokenStatus } from '@prisma/client';
import { operatingDayFor } from '../src/utils/time';
import { formatTokenNumber } from '../src/utils/token';

const prisma = new PrismaClient();
const DEMO_PASSWORD = 'DemoPassword123!';

const HOURS_STANDARD = {
  mon: { open: '08:30', close: '18:00', closed: false },
  tue: { open: '08:30', close: '18:00', closed: false },
  wed: { open: '08:30', close: '18:00', closed: false },
  thu: { open: '08:30', close: '18:00', closed: false },
  fri: { open: '08:30', close: '18:00', closed: false },
  sat: { open: '09:00', close: '14:00', closed: false },
  sun: { open: '00:00', close: '00:00', closed: true },
};

async function main() {
  console.log('Seeding QueueLess demo database…');
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);

  // Clean slate for repeatable seeding
  await prisma.queueEvent.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.counter.updateMany({ data: { currentTokenId: null } });
  await prisma.token.deleteMany();
  await prisma.counterAssignment.deleteMany();
  await prisma.counterQueue.deleteMany();
  await prisma.counter.deleteMany();
  await prisma.queue.deleteMany();
  await prisma.service.deleteMany();
  await prisma.organisationMember.deleteMany();
  await prisma.organisation.deleteMany();
  await prisma.user.deleteMany();

  // ---- Customers ----
  const customers = await Promise.all(
    [
      { name: 'Arjun Nair', email: 'arjun@demo.queueless.app', phone: '+91 98201 11001' },
      { name: 'Meera Krishnan', email: 'meera@demo.queueless.app', phone: '+91 98201 11002' },
      { name: 'Rahul Verma', email: 'rahul@demo.queueless.app', phone: '+91 98201 11003' },
      { name: 'Priya Menon', email: 'priya@demo.queueless.app', phone: '+91 98201 11004' },
      { name: 'Siddharth Rao', email: 'siddharth@demo.queueless.app', phone: '+91 98201 11005' },
    ].map((c) => prisma.user.create({ data: { ...c, passwordHash, role: 'CUSTOMER' } })),
  );

  const today = operatingDayFor('UTC');

  // Helper to build an organisation with admin, staff, services, queues, counters
  async function seedOrg(spec: {
    name: string;
    slug: string;
    type: OrganisationType;
    description: string;
    address: string;
    city: string;
    contactEmail: string;
    contactPhone: string;
    announcement?: string;
    admin: { name: string; email: string; phone: string };
    staff: { key: string; name: string; email: string; phone: string }[];
    services: {
      key: string;
      name: string;
      description: string;
      avgMinutes: number;
      prefix: string;
      maxCapacity?: number;
      remote?: boolean;
      status?: 'OPEN' | 'PAUSED' | 'CLOSED';
    }[];
    counters: { name: string; open: boolean; queueKeys: string[]; staffKeys: string[] }[];
  }) {
    const org = await prisma.organisation.create({
      data: {
        name: spec.name,
        slug: spec.slug,
        organisationType: spec.type,
        description: spec.description,
        address: spec.address,
        city: spec.city,
        contactEmail: spec.contactEmail,
        contactPhone: spec.contactPhone,
        timezone: 'UTC',
        operatingHours: HOURS_STANDARD,
        displayAnnouncement: spec.announcement ?? null,
      },
    });

    const adminUser = await prisma.user.create({
      data: { name: spec.admin.name, email: spec.admin.email, phone: spec.admin.phone, passwordHash, role: 'ADMIN' },
    });
    await prisma.organisationMember.create({ data: { userId: adminUser.id, organisationId: org.id, role: 'ADMIN' } });

    const staffMap = new Map<string, string>();
    for (const st of spec.staff) {
      const u = await prisma.user.create({
        data: { name: st.name, email: st.email, phone: st.phone, passwordHash, role: 'STAFF' },
      });
      await prisma.organisationMember.create({ data: { userId: u.id, organisationId: org.id, role: 'STAFF' } });
      staffMap.set(st.key, u.id);
    }

    const queueMap = new Map<string, { id: string; prefix: string; avg: number }>();
    for (const svc of spec.services) {
      const service = await prisma.service.create({
        data: {
          organisationId: org.id,
          name: svc.name,
          description: svc.description,
          averageServiceTime: svc.avgMinutes,
          remoteJoiningEnabled: svc.remote ?? true,
          walkInEnabled: true,
        },
      });
      const queue = await prisma.queue.create({
        data: {
          organisationId: org.id,
          serviceId: service.id,
          name: svc.name,
          tokenPrefix: svc.prefix,
          maxCapacity: svc.maxCapacity ?? 120,
          status: svc.status ?? 'OPEN',
          operatingDay: today,
          nextTokenNumber: 1,
        },
      });
      queueMap.set(svc.key, { id: queue.id, prefix: svc.prefix, avg: svc.avgMinutes });
    }

    const counterMap = new Map<string, string>();
    for (const c of spec.counters) {
      const counter = await prisma.counter.create({
        data: {
          organisationId: org.id,
          name: c.name,
          status: c.open ? 'OPEN' : 'CLOSED',
          queues: { create: c.queueKeys.map((k) => ({ queueId: queueMap.get(k)!.id })) },
          assignments: { create: c.staffKeys.map((k) => ({ staffUserId: staffMap.get(k)! })) },
        },
      });
      counterMap.set(c.name, counter.id);
    }

    return { org, adminUser, staffMap, queueMap, counterMap };
  }

  // =========================================================================
  // 1. CityCare Clinic
  // =========================================================================
  const cityCare = await seedOrg({
    name: 'CityCare Clinic',
    slug: 'citycare-clinic',
    type: 'HOSPITAL',
    description: 'Multi-specialty outpatient clinic offering consultations, dental care, dermatology, and an in-house pharmacy.',
    address: '42 MG Road, Indiranagar',
    city: 'Bengaluru',
    contactEmail: 'care@citycare.demo',
    contactPhone: '+91 80 4123 9000',
    announcement: 'Please keep your digital token ready when called. Pharmacy is located on the ground floor.',
    admin: { name: 'Dr. Kavita Iyer', email: 'admin@citycare.demo', phone: '+91 98450 10001' },
    staff: [
      { key: 'sharma', name: 'Dr. Rohan Sharma', email: 'dr.sharma@citycare.demo', phone: '+91 98450 10002' },
      { key: 'patel', name: 'Dr. Neha Patel', email: 'dr.patel@citycare.demo', phone: '+91 98450 10003' },
      { key: 'pharm', name: 'Anil Deshmukh', email: 'pharmacy@citycare.demo', phone: '+91 98450 10004' },
    ],
    services: [
      { key: 'general', name: 'General Consultation', description: 'Primary care visits, check-ups and referrals.', avgMinutes: 8, prefix: 'A', maxCapacity: 80 },
      { key: 'dental', name: 'Dental Consultation', description: 'Routine dental exams, scaling and oral care.', avgMinutes: 15, prefix: 'D', maxCapacity: 40 },
      { key: 'derm', name: 'Dermatology', description: 'Skin, hair and allergy specialist consultations.', avgMinutes: 12, prefix: 'S', maxCapacity: 50 },
      { key: 'pharmacy', name: 'Pharmacy', description: 'Prescription dispensing and medication guidance.', avgMinutes: 4, prefix: 'P', maxCapacity: 120 },
    ],
    counters: [
      { name: 'Room 1 — General', open: true, queueKeys: ['general'], staffKeys: ['sharma'] },
      { name: 'Room 2 — General & Derm', open: true, queueKeys: ['general', 'derm'], staffKeys: ['patel'] },
      { name: 'Dental Suite', open: true, queueKeys: ['dental'], staffKeys: ['patel'] },
      { name: 'Pharmacy Desk', open: true, queueKeys: ['pharmacy'], staffKeys: ['pharm'] },
    ],
  });

  // =========================================================================
  // 2. Metro Bank
  // =========================================================================
  const metroBank = await seedOrg({
    name: 'Metro Bank',
    slug: 'metro-bank',
    type: 'BANK',
    description: 'Full-service retail banking branch for cash transactions, account services, and personal loan advisory.',
    address: '15 Nariman Point',
    city: 'Mumbai',
    contactEmail: 'branch@metrobank.demo',
    contactPhone: '+91 22 6123 4400',
    announcement: 'Keep your ID ready for KYC and cash transactions above ₹50,000.',
    admin: { name: 'Vikram Malhotra', email: 'admin@metrobank.demo', phone: '+91 98200 20001' },
    staff: [
      { key: 'teller', name: 'Sunita Joshi', email: 'teller1@metrobank.demo', phone: '+91 98200 20002' },
      { key: 'advisor', name: 'Karan Mehta', email: 'advisor1@metrobank.demo', phone: '+91 98200 20003' },
    ],
    services: [
      { key: 'teller', name: 'Cash & Teller', description: 'Deposits, withdrawals, cheque clearing and drafts.', avgMinutes: 5, prefix: 'T' },
      { key: 'accounts', name: 'Account Services', description: 'New accounts, KYC updates, debit cards and statements.', avgMinutes: 10, prefix: 'B' },
      { key: 'loans', name: 'Loans & Advisory', description: 'Home, auto and personal loan consultations.', avgMinutes: 20, prefix: 'L' },
    ],
    counters: [
      { name: 'Teller Window 1', open: true, queueKeys: ['teller'], staffKeys: ['teller'] },
      { name: 'Relationship Desk 1', open: true, queueKeys: ['accounts', 'loans'], staffKeys: ['advisor'] },
    ],
  });

  // =========================================================================
  // 3. Central College Administration
  // =========================================================================
  const college = await seedOrg({
    name: 'Central College Administration',
    slug: 'central-college-administration',
    type: 'EDUCATION',
    description: 'Student services block handling admissions, official transcripts, certificates and tuition fee payments.',
    address: 'Academic Block A, University Campus',
    city: 'Pune',
    contactEmail: 'adminoffice@centralcollege.demo',
    contactPhone: '+91 20 2565 7800',
    announcement: 'Bring your student ID card for transcript and bonafide certificate requests.',
    admin: { name: 'Prof. Deepa Kulkarni', email: 'admin@centralcollege.demo', phone: '+91 98230 30001' },
    staff: [{ key: 'desk', name: 'Suresh Pawar', email: 'desk1@centralcollege.demo', phone: '+91 98230 30002' }],
    services: [
      { key: 'admissions', name: 'Admissions & Enrolment', description: 'Document verification and course registration.', avgMinutes: 10, prefix: 'E' },
      { key: 'registrar', name: 'Registrar & Transcripts', description: 'Degree certificates, mark sheets and attestations.', avgMinutes: 7, prefix: 'R' },
      { key: 'fees', name: 'Fee Counter', description: 'Tuition payments, receipts and scholarship queries.', avgMinutes: 4, prefix: 'F' },
    ],
    counters: [
      { name: 'Counter 1 — Admissions', open: true, queueKeys: ['admissions', 'registrar'], staffKeys: ['desk'] },
      { name: 'Counter 2 — Fees', open: true, queueKeys: ['fees'], staffKeys: ['desk'] },
    ],
  });

  // =========================================================================
  // 4. QuickServe Service Centre
  // =========================================================================
  const quickServe = await seedOrg({
    name: 'QuickServe Service Centre',
    slug: 'quickserve-service-centre',
    type: 'SERVICE_CENTRE',
    description: 'Authorised electronics diagnostics, express same-day repairs, and warranty claim processing.',
    address: '88 Residency Road',
    city: 'Hyderabad',
    contactEmail: 'support@quickserve.demo',
    contactPhone: '+91 40 2341 5500',
    announcement: 'Back up your device before handing it over for diagnostics.',
    admin: { name: 'Farhan Siddiqui', email: 'admin@quickserve.demo', phone: '+91 98490 40001' },
    staff: [{ key: 'tech', name: 'Ritu Verma', email: 'tech1@quickserve.demo', phone: '+91 98490 40002' }],
    services: [
      { key: 'diag', name: 'Device Diagnostics', description: 'Quick hardware and software troubleshooting.', avgMinutes: 8, prefix: 'Q' },
      { key: 'repair', name: 'Express Repairs', description: 'Battery, screen and port replacements.', avgMinutes: 15, prefix: 'X' },
      { key: 'warranty', name: 'Warranty Claims', description: 'Replacement approvals and coverage checks.', avgMinutes: 6, prefix: 'W', remote: false },
    ],
    counters: [
      { name: 'Tech Bay 1', open: true, queueKeys: ['diag', 'repair', 'warranty'], staffKeys: ['tech'] },
    ],
  });

  // =========================================================================
  // Seed realistic today + 14-day history for analytics & immediate live UX
  // =========================================================================

  // CityCare General Consultation live queue today:
  //   A001 COMPLETED, A002 COMPLETED, A003 SERVING (Room 1), A004 WAITING (Meera), A005 WAITING (Rahul), A006 WAITING (Walk-in)
  // Note: Arjun is kept free of CityCare General Consultation so he can immediately demo Workflow A!
  const genQ = cityCare.queueMap.get('general')!;
  const room1 = cityCare.counterMap.get('Room 1 — General')!;
  const room2 = cityCare.counterMap.get('Room 2 — General & Derm')!;
  const pharmQ = cityCare.queueMap.get('pharmacy')!;
  const pharmDesk = cityCare.counterMap.get('Pharmacy Desk')!;
  const sharmaId = cityCare.staffMap.get('sharma')!;
  const patelId = cityCare.staffMap.get('patel')!;
  const pharmId = cityCare.staffMap.get('pharm')!;

  const minsAgo = (m: number) => new Date(Date.now() - m * 60000);

  const seedTodayToken = async (opts: {
    orgId: string;
    queueId: string;
    prefix: string;
    seq: number;
    status: TokenStatus;
    customerId?: string | null;
    guestName?: string | null;
    counterId?: string | null;
    servedByUserId?: string | null;
    joiningType?: 'REMOTE' | 'WALK_IN';
    joinedAgo: number;
    calledAgo?: number;
    startedAgo?: number;
    completedAgo?: number;
    setCurrentOnCounter?: boolean;
  }) => {
    const t = await prisma.token.create({
      data: {
        organisationId: opts.orgId,
        queueId: opts.queueId,
        customerId: opts.customerId ?? null,
        guestName: opts.guestName ?? null,
        counterId: opts.counterId ?? null,
        servedByUserId: opts.servedByUserId ?? null,
        sequence: opts.seq,
        tokenNumber: formatTokenNumber(opts.prefix, opts.seq),
        operatingDay: today,
        status: opts.status,
        joiningType: opts.joiningType ?? 'REMOTE',
        joinedAt: minsAgo(opts.joinedAgo),
        calledAt: opts.calledAgo != null ? minsAgo(opts.calledAgo) : null,
        serviceStartedAt: opts.startedAgo != null ? minsAgo(opts.startedAgo) : null,
        completedAt: opts.completedAgo != null ? minsAgo(opts.completedAgo) : null,
      },
    });
    if (opts.setCurrentOnCounter && opts.counterId) {
      await prisma.counter.update({ where: { id: opts.counterId }, data: { currentTokenId: t.id } });
    }
    return t;
  };

  await seedTodayToken({ orgId: cityCare.org.id, queueId: genQ.id, prefix: 'A', seq: 1, status: 'COMPLETED', customerId: customers[0].id, counterId: room1, servedByUserId: sharmaId, joinedAgo: 62, calledAgo: 55, startedAgo: 54, completedAgo: 46 });
  await seedTodayToken({ orgId: cityCare.org.id, queueId: genQ.id, prefix: 'A', seq: 2, status: 'COMPLETED', guestName: 'Lakshmi Rao', joiningType: 'WALK_IN', counterId: room2, servedByUserId: patelId, joinedAgo: 48, calledAgo: 40, startedAgo: 39, completedAgo: 30 });
  const a003 = await seedTodayToken({ orgId: cityCare.org.id, queueId: genQ.id, prefix: 'A', seq: 3, status: 'SERVING', customerId: customers[4].id, counterId: room1, servedByUserId: sharmaId, joinedAgo: 28, calledAgo: 10, startedAgo: 8, setCurrentOnCounter: true });
  const a004 = await seedTodayToken({ orgId: cityCare.org.id, queueId: genQ.id, prefix: 'A', seq: 4, status: 'WAITING', customerId: customers[1].id, joinedAgo: 18 });
  await seedTodayToken({ orgId: cityCare.org.id, queueId: genQ.id, prefix: 'A', seq: 5, status: 'WAITING', customerId: customers[2].id, joinedAgo: 12 });
  await seedTodayToken({ orgId: cityCare.org.id, queueId: genQ.id, prefix: 'A', seq: 6, status: 'WAITING', guestName: 'Ramesh Gupta', joiningType: 'WALK_IN', joinedAgo: 5 });
  await prisma.queue.update({ where: { id: genQ.id }, data: { nextTokenNumber: 7, operatingDay: today } });

  // CityCare Pharmacy live queue today
  await seedTodayToken({ orgId: cityCare.org.id, queueId: pharmQ.id, prefix: 'P', seq: 1, status: 'SERVING', guestName: 'Savitri Devi', joiningType: 'WALK_IN', counterId: pharmDesk, servedByUserId: pharmId, joinedAgo: 15, calledAgo: 4, startedAgo: 3, setCurrentOnCounter: true });
  await seedTodayToken({ orgId: cityCare.org.id, queueId: pharmQ.id, prefix: 'P', seq: 2, status: 'WAITING', customerId: customers[3].id, joinedAgo: 7 });
  await prisma.queue.update({ where: { id: pharmQ.id }, data: { nextTokenNumber: 3, operatingDay: today } });

  // Metro Bank Teller live queue today
  const tellerQ = metroBank.queueMap.get('teller')!;
  const tellerWin = metroBank.counterMap.get('Teller Window 1')!;
  await seedTodayToken({ orgId: metroBank.org.id, queueId: tellerQ.id, prefix: 'T', seq: 1, status: 'SERVING', guestName: 'Amit Kapoor', joiningType: 'WALK_IN', counterId: tellerWin, servedByUserId: metroBank.staffMap.get('teller')!, joinedAgo: 20, calledAgo: 5, startedAgo: 4, setCurrentOnCounter: true });
  await seedTodayToken({ orgId: metroBank.org.id, queueId: tellerQ.id, prefix: 'T', seq: 2, status: 'WAITING', guestName: 'Deepak Shah', joiningType: 'WALK_IN', joinedAgo: 9 });
  await prisma.queue.update({ where: { id: tellerQ.id }, data: { nextTokenNumber: 3, operatingDay: today } });

  // Seed 14 days of deterministic historical visits for CityCare Clinic & Metro Bank
  const seedHistory = async (
    orgId: string,
    queues: { id: string; prefix: string; avg: number; counterId: string; staffId: string }[],
  ) => {
    for (let daysBack = 1; daysBack <= 14; daysBack++) {
      const baseDate = new Date(Date.now() - daysBack * 86400000);
      const dayStr = operatingDayFor('UTC', baseDate);
      for (const q of queues) {
        const count = 8 + ((daysBack * 3 + q.prefix.charCodeAt(0)) % 9); // 8..16 per day
        for (let seq = 1; seq <= count; seq++) {
          const hour = 9 + Math.floor((seq / count) * 8); // 09:00..16:59
          const minute = (seq * 17) % 60;
          const joined = new Date(`${dayStr}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00Z`);
          const isCancelled = seq % 9 === 0;
          const isNoShow = !isCancelled && seq % 13 === 0;
          const waitMin = 4 + ((seq * 5 + daysBack) % 16);
          const svcMin = Math.max(2, q.avg - 2 + ((seq + daysBack) % 6));
          const called = isCancelled ? null : new Date(joined.getTime() + waitMin * 60000);
          const started = called && !isNoShow ? new Date(called.getTime() + 60000) : null;
          const completed = started ? new Date(started.getTime() + svcMin * 60000) : null;

          await prisma.token.create({
            data: {
              organisationId: orgId,
              queueId: q.id,
              customerId: seq % 2 === 0 ? customers[seq % customers.length].id : null,
              guestName: seq % 2 === 1 ? `Visitor ${dayStr.slice(5)}-${seq}` : null,
              counterId: isCancelled ? null : q.counterId,
              servedByUserId: isCancelled ? null : q.staffId,
              sequence: seq,
              tokenNumber: formatTokenNumber(q.prefix, seq),
              operatingDay: dayStr,
              status: isCancelled ? 'CANCELLED' : isNoShow ? 'NO_SHOW' : 'COMPLETED',
              joiningType: seq % 3 === 0 ? 'WALK_IN' : 'REMOTE',
              joinedAt: joined,
              calledAt: called,
              serviceStartedAt: started,
              completedAt: completed,
              cancelledAt: isCancelled || isNoShow ? new Date(joined.getTime() + 10 * 60000) : null,
              cancelReason: isCancelled ? 'Cancelled by customer' : null,
            },
          });
        }
      }
    }
  };

  await seedHistory(cityCare.org.id, [
    { ...genQ, counterId: room1, staffId: sharmaId },
    { ...cityCare.queueMap.get('dental')!, counterId: cityCare.counterMap.get('Dental Suite')!, staffId: patelId },
    { ...cityCare.queueMap.get('derm')!, counterId: room2, staffId: patelId },
    { ...pharmQ, counterId: pharmDesk, staffId: pharmId },
  ]);
  await seedHistory(metroBank.org.id, [
    { ...tellerQ, counterId: tellerWin, staffId: metroBank.staffMap.get('teller')! },
    { ...metroBank.queueMap.get('accounts')!, counterId: metroBank.counterMap.get('Relationship Desk 1')!, staffId: metroBank.staffMap.get('advisor')! },
  ]);

  // Seed initial notifications & events
  await prisma.notification.createMany({
    data: [
      {
        userId: customers[1].id,
        tokenId: a004.id,
        type: 'TOKEN_CREATED',
        title: 'Token A004 confirmed',
        message: 'You joined General Consultation at CityCare Clinic. You are next in line.',
      },
      {
        userId: customers[4].id,
        tokenId: a003.id,
        type: 'TOKEN_SERVING',
        title: 'Now serving A003',
        message: 'You are being served at Room 1 — General.',
      },
    ],
  });

  await prisma.queueEvent.createMany({
    data: [
      { organisationId: cityCare.org.id, queueId: genQ.id, counterId: room1, staffUserId: sharmaId, tokenId: a003.id, eventType: 'TOKEN_SERVING', metadata: { tokenNumber: 'A003' } },
      { organisationId: cityCare.org.id, queueId: genQ.id, tokenId: a004.id, eventType: 'TOKEN_JOINED', metadata: { tokenNumber: 'A004' } },
    ],
  });

  console.log('✅ Seed complete! Organisations: CityCare Clinic, Metro Bank, Central College Administration, QuickServe Service Centre');
  console.log('   Demo password for all seeded accounts:', DEMO_PASSWORD);
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

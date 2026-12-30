import { z } from 'zod';

const uuid = z.string().uuid('Invalid identifier');
const optionalTrimmed = (max = 200) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v === '' ? null : v));

const dayHoursSchema = z
  .object({
    open: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:MM format'),
    close: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:MM format'),
    closed: z.boolean().optional(),
  })
  .optional();

export const operatingHoursSchema = z
  .object({
    mon: dayHoursSchema,
    tue: dayHoursSchema,
    wed: dayHoursSchema,
    thu: dayHoursSchema,
    fri: dayHoursSchema,
    sat: dayHoursSchema,
    sun: dayHoursSchema,
  })
  .nullable()
  .optional();

export const orgTypes = [
  'HOSPITAL',
  'BANK',
  'EDUCATION',
  'GOVERNMENT',
  'SALON',
  'LABORATORY',
  'SERVICE_CENTRE',
  'OTHER',
] as const;

export const idParam = z.object({ id: uuid });
export const orgIdQuery = z.object({ organisationId: uuid });

// ---- Auth ----
export const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(120),
  email: z.string().trim().email('Please enter a valid email address').max(200),
  phone: optionalTrimmed(30),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
});

export const registerOrgSchema = registerSchema.extend({
  organisation: z.object({
    name: z.string().trim().min(2).max(150),
    organisationType: z.enum(orgTypes),
    description: optionalTrimmed(600),
    address: optionalTrimmed(240),
    city: optionalTrimmed(100),
    contactEmail: z.string().trim().email().max(200).optional().nullable().or(z.literal('')).transform((v) => v || null),
    contactPhone: optionalTrimmed(30),
    timezone: z.string().trim().max(64).optional(),
  }),
});

export const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

export const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  phone: optionalTrimmed(30),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8, 'New password must be at least 8 characters').max(128),
});

// ---- Organisations ----
export const listOrgsQuery = z.object({
  search: z.string().trim().max(120).optional(),
  type: z.enum(orgTypes).optional(),
  city: z.string().trim().max(100).optional(),
});

export const createOrgSchema = z.object({
  name: z.string().trim().min(2).max(150),
  organisationType: z.enum(orgTypes),
  description: optionalTrimmed(600),
  address: optionalTrimmed(240),
  city: optionalTrimmed(100),
  contactEmail: z.string().trim().email().max(200).optional().nullable().or(z.literal('')).transform((v) => v || null),
  contactPhone: optionalTrimmed(30),
  logoUrl: z.string().trim().url().max(400).optional().nullable().or(z.literal('')).transform((v) => v || null),
  timezone: z.string().trim().max(64).optional(),
  operatingHours: operatingHoursSchema,
  enforceOperatingHours: z.boolean().optional(),
  allowCustomerCancel: z.boolean().optional(),
  staffCanCancel: z.boolean().optional(),
  approachingThreshold: z.coerce.number().int().min(1).max(20).optional(),
  displayAnnouncement: optionalTrimmed(240),
});

export const updateOrgSchema = createOrgSchema.partial();

// ---- Services ----
export const createServiceSchema = z.object({
  organisationId: uuid,
  name: z.string().trim().min(2).max(120),
  description: optionalTrimmed(500),
  averageServiceTime: z.coerce.number().int().min(1).max(240),
  remoteJoiningEnabled: z.boolean().optional().default(true),
  walkInEnabled: z.boolean().optional().default(true),
  isActive: z.boolean().optional().default(true),
  createQueue: z
    .object({
      name: z.string().trim().min(2).max(120).optional(),
      tokenPrefix: z.string().trim().min(1).max(4).regex(/^[A-Za-z0-9]+$/, 'Prefix must be letters or digits'),
      maxCapacity: z.coerce.number().int().min(1).max(5000).nullable().optional(),
    })
    .optional(),
});

export const updateServiceSchema = createServiceSchema.omit({ organisationId: true, createQueue: true }).partial();

// ---- Queues ----
export const createQueueSchema = z.object({
  organisationId: uuid,
  serviceId: uuid,
  name: z.string().trim().min(2).max(120),
  tokenPrefix: z.string().trim().min(1).max(4).regex(/^[A-Za-z0-9]+$/, 'Prefix must be 1–4 letters or digits'),
  maxCapacity: z.coerce.number().int().min(1).max(5000).nullable().optional(),
  operatingHours: operatingHoursSchema,
});

export const updateQueueSchema = createQueueSchema.omit({ organisationId: true, serviceId: true }).partial();

export const closeQueueSchema = z.object({
  cancelRemaining: z.boolean().optional().default(false),
});

// ---- Tokens ----
export const joinQueueSchema = z.object({
  joiningType: z.enum(['REMOTE', 'WALK_IN']).default('REMOTE'),
});

export const walkInSchema = z.object({
  guestName: z.string().trim().min(1, 'Customer name is required').max(120),
  guestPhone: optionalTrimmed(30),
});

export const callTokenSchema = z.object({ counterId: uuid });
export const cancelTokenSchema = z.object({ reason: optionalTrimmed(200) });

export const listTokensQuery = z.object({
  scope: z.enum(['active', 'today', 'all']).default('active'),
  search: z.string().trim().max(100).optional(),
  queueId: uuid.optional(),
  organisationId: uuid.optional(),
  limit: z.coerce.number().int().min(1).max(500).optional(),
});

// ---- Counters ----
export const createCounterSchema = z.object({
  organisationId: uuid,
  name: z.string().trim().min(1).max(80),
  isActive: z.boolean().optional().default(true),
  queueIds: z.array(uuid).optional().default([]),
  staffUserIds: z.array(uuid).optional().default([]),
});

export const updateCounterSchema = createCounterSchema.omit({ organisationId: true }).partial();

// ---- Staff ----
export const createStaffSchema = z.object({
  organisationId: uuid,
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(200),
  phone: optionalTrimmed(30),
  password: z.string().min(8).max(128),
  role: z.enum(['STAFF', 'ADMIN']).default('STAFF'),
  counterIds: z.array(uuid).optional().default([]),
});

export const updateStaffSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  phone: optionalTrimmed(30),
  role: z.enum(['STAFF', 'ADMIN']).optional(),
  isActive: z.boolean().optional(),
  counterIds: z.array(uuid).optional(),
  password: z.string().min(8).max(128).optional(),
});

// ---- Analytics & notifications ----
export const analyticsQuery = z.object({
  organisationId: uuid,
  days: z.coerce.number().int().min(1).max(365).default(30),
});

export const notificationsQuery = z.object({
  unreadOnly: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

import { PrismaClient } from '@prisma/client';
import { env } from './env';

/** Single shared Prisma client (connection pool) for the whole process. */
export const prisma = new PrismaClient({
  log: env.isProd ? ['error'] : ['error', 'warn'],
});

export type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

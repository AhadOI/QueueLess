import type { NotificationType, Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import { emitNotification } from '../sockets/emitter';

/**
 * Notification delivery.
 *
 * Each notification is persisted (the in-app inbox) and fanned out to every
 * registered channel. Only the in-app channel (DB + Socket.IO) is implemented
 * for the MVP. Email / SMS / push providers can be added later by implementing
 * `NotificationChannelAdapter` and registering it in `channels` — no queue
 * logic has to change. We deliberately do NOT pretend those channels work.
 */

export interface NotificationPayload {
  userId: string;
  title: string;
  message: string;
  type: NotificationType;
  tokenId?: string | null;
}

export interface NotificationChannelAdapter {
  name: string;
  send(notification: { id: string } & NotificationPayload): Promise<void>;
}

const inAppChannel: NotificationChannelAdapter = {
  name: 'in-app',
  async send(notification) {
    emitNotification(notification.userId, notification);
  },
};

// Future: if (process.env.SMTP_URL) channels.push(emailChannel) etc.
const channels: NotificationChannelAdapter[] = [inAppChannel];

export async function notify(payload: NotificationPayload) {
  const record = await prisma.notification.create({
    data: {
      userId: payload.userId,
      title: payload.title,
      message: payload.message,
      type: payload.type,
      tokenId: payload.tokenId ?? null,
    },
  });
  await Promise.all(
    channels.map((c) =>
      c.send({ ...payload, ...record }).catch((err) => console.error(`Notification channel ${c.name} failed`, err)),
    ),
  );
  return record;
}

/** Fire-and-forget variant for use after a transaction has committed. */
export function notifySafe(payload: NotificationPayload) {
  notify(payload).catch((err) => console.error('Failed to create notification', err));
}

export async function listNotifications(userId: string, opts: { unreadOnly?: boolean; limit?: number }) {
  const where: Prisma.NotificationWhereInput = { userId, ...(opts.unreadOnly ? { isRead: false } : {}) };
  const [items, unreadCount] = await Promise.all([
    prisma.notification.findMany({ where, orderBy: { createdAt: 'desc' }, take: opts.limit ?? 50 }),
    prisma.notification.count({ where: { userId, isRead: false } }),
  ]);
  return { items, unreadCount };
}

export async function markRead(userId: string, id: string) {
  await prisma.notification.updateMany({ where: { id, userId }, data: { isRead: true } });
}

export async function markAllRead(userId: string) {
  await prisma.notification.updateMany({ where: { userId, isRead: false }, data: { isRead: true } });
}

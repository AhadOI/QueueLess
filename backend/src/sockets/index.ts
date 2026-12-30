import type { Server as HttpServer } from 'http';
import { Server, type Socket } from 'socket.io';
import { env } from '../config/env';
import { SESSION_COOKIE } from '../config/constants';
import { resolveUserFromToken, type AuthUser } from '../middleware/auth';
import { getMembership } from '../services/access.service';
import { findOrganisation } from '../services/organisation.service';
import { rooms, setIO } from './emitter';

/**
 * Socket.IO gateway.
 *
 * Authentication reads the same httpOnly session cookie (or `auth.token`
 * fallback for non-browser clients/tests). Unauthenticated sockets are
 * allowed ONLY for public waiting-room display screens and public queue rooms;
 * private organisation rooms (`org:<id>`) verify active membership on every
 * subscription attempt.
 */

function parseCookies(header?: string): Record<string, string> {
  if (!header) return {};
  return Object.fromEntries(
    header
      .split(';')
      .map((p) => p.trim().split('='))
      .filter(([k]) => Boolean(k))
      .map(([k, ...v]) => [k, decodeURIComponent(v.join('='))]),
  );
}

interface SocketData {
  user: AuthUser | null;
}

type Ack = (res: { ok: boolean; error?: string }) => void;

export function attachSockets(httpServer: HttpServer) {
  const io = new Server(httpServer, {
    cors: { origin: env.isProd ? env.corsOrigins : true, credentials: true },
    path: '/socket.io',
  });

  io.use(async (socket, next) => {
    try {
      const cookies = parseCookies(socket.handshake.headers.cookie);
      const raw = (socket.handshake.auth?.token as string | undefined) ?? cookies[SESSION_COOKIE] ?? null;
      (socket.data as SocketData).user = await resolveUserFromToken(raw);
      next();
    } catch (err) {
      next(err as Error);
    }
  });

  io.on('connection', (socket: Socket) => {
    const user = (socket.data as SocketData).user;
    if (user) socket.join(rooms.user(user.id));

    socket.on('subscribe:queue', (queueId: string, ack?: Ack) => {
      if (typeof queueId !== 'string' || !queueId) return ack?.({ ok: false, error: 'Invalid queue id' });
      socket.join(rooms.queue(queueId));
      ack?.({ ok: true });
    });

    socket.on('unsubscribe:queue', (queueId: string) => {
      if (typeof queueId === 'string') socket.leave(rooms.queue(queueId));
    });

    socket.on('subscribe:display', async (slugOrId: string, ack?: Ack) => {
      try {
        const org = await findOrganisation(slugOrId);
        socket.join(rooms.display(org.id));
        ack?.({ ok: true });
      } catch {
        ack?.({ ok: false, error: 'Organisation not found' });
      }
    });

    socket.on('subscribe:organisation', async (organisationId: string, ack?: Ack) => {
      if (!user) return ack?.({ ok: false, error: 'Authentication required' });
      if (typeof organisationId !== 'string') return ack?.({ ok: false, error: 'Invalid organisation id' });
      const m = await getMembership(user.id, organisationId);
      if (!m || !m.isActive) return ack?.({ ok: false, error: 'Forbidden: not a member of this organisation' });
      socket.join(rooms.org(organisationId));
      ack?.({ ok: true });
    });

    socket.on('unsubscribe:organisation', (organisationId: string) => {
      if (typeof organisationId === 'string') socket.leave(rooms.org(organisationId));
    });
  });

  setIO(io);
  return io;
}

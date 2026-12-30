import { io, type Socket } from 'socket.io-client';

const socketUrl = import.meta.env.VITE_API_URL ? import.meta.env.VITE_API_URL.replace(/\/$/, '') : undefined;

let socket: Socket | null = null;

/**
 * Shared Socket.IO connection. Cookies are sent automatically on the
 * handshake (same-origin via Vite proxy or `withCredentials: true` across
 * origins). Call `reconnectSocket()` after login / logout so the server
 * refreshes the socket's authenticated user.
 */
export function getSocket(): Socket {
  if (!socket) {
    socket = io(socketUrl ?? '/', {
      path: '/socket.io',
      withCredentials: true,
      autoConnect: true,
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 8000,
    });
  }
  return socket;
}

export function reconnectSocket() {
  if (socket) {
    socket.disconnect();
    socket.connect();
  }
}

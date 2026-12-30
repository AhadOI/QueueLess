import { useEffect, useRef, useState } from 'react';
import { getSocket } from '../services/socket';

/**
 * Subscribes to a Socket.IO room and invokes `onEvent` whenever matching
 * events arrive. Automatically re-subscribes AND calls `onReconnect` after
 * network drops so the UI never displays stale queue state.
 */
export function useLiveRoom(options: {
  room?: { type: 'queue' | 'organisation' | 'display'; id: string } | null;
  events: string[];
  onEvent: (event: string, payload: unknown) => void;
  onReconnect?: () => void;
}) {
  const [connected, setConnected] = useState(() => getSocket().connected);
  const eventRef = useRef(options.onEvent);
  const reconnectRef = useRef(options.onReconnect);
  eventRef.current = options.onEvent;
  reconnectRef.current = options.onReconnect;

  const roomType = options.room?.type;
  const roomId = options.room?.id;
  const eventsKey = options.events.join(',');

  useEffect(() => {
    const socket = getSocket();
    let hadConnected = socket.connected;

    const subscribe = () => {
      if (roomType && roomId) {
        socket.emit(`subscribe:${roomType}`, roomId);
      }
    };

    const handleConnect = () => {
      setConnected(true);
      subscribe();
      if (hadConnected) {
        reconnectRef.current?.();
      }
      hadConnected = true;
    };
    const handleDisconnect = () => setConnected(false);

    if (socket.connected) subscribe();

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);

    const eventNames = eventsKey.split(',').filter(Boolean);
    const handlers = eventNames.map((ev) => {
      const fn = (payload: unknown) => eventRef.current(ev, payload);
      socket.on(ev, fn);
      return [ev, fn] as const;
    });

    return () => {
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      for (const [ev, fn] of handlers) socket.off(ev, fn);
      if (roomType && roomId && roomType !== 'display') {
        socket.emit(`unsubscribe:${roomType}`, roomId);
      }
    };
  }, [roomType, roomId, eventsKey]);

  return { connected };
}

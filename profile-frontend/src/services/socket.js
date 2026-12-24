import { io } from 'socket.io-client';
import { BACKEND_URL } from './api';

let socket = null;

export const getSocket = () => {
  if (!socket) {
    const backend = new URL(BACKEND_URL || '/', window.location.origin);

    socket = io(backend.origin, {
      path: `${backend.pathname.replace(/\/+$/, '')}/socket.io`,
      withCredentials: true,
      transports: ['websocket', 'polling'],
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1000
    });
  }

  return socket;
};

export const disconnectSocket = () => {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
};

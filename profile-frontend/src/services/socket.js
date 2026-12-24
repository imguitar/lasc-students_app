import { io } from 'socket.io-client';

let socket = null;

export const getSocket = () => {
  if (!socket) {
    let socketUrl = window.location.origin;
    const apiUrl = import.meta.env.VITE_API_URL;
    if (apiUrl && apiUrl.startsWith('http')) {
      try {
        const urlObj = new URL(apiUrl);
        socketUrl = urlObj.origin;
      } catch (e) {
        socketUrl = window.location.origin;
      }
    }

    socket = io(socketUrl, {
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

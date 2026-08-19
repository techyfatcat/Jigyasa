import {
  io,
  Socket,
} from "socket.io-client";

const SOCKET_URL =
  process.env.NEXT_PUBLIC_API_URL ||
  "http://localhost:5000";

let socket: Socket | null = null;

export function getSocket(): Socket {
  if (!socket) {
    socket = io(SOCKET_URL, {
      autoConnect: false,

      /*
       * Keep trying when the user's
       * internet temporarily disappears.
       */
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 500,
      reconnectionDelayMax: 3000,

      transports: ["websocket"],
    });
  }

  return socket;
}
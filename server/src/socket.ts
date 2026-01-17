import type { Server as HttpServer } from "node:http";
import { Server } from "socket.io";
import { env } from "./env";

let io: Server | null = null;

export function initSocket(server: HttpServer) {
  io = new Server(server, {
    cors: {
      origin: env.CLIENT_ORIGIN,
      credentials: true
    }
  });

  io.on("connection", (socket) => {
    socket.on("join-duel", (duelId: string) => {
      socket.join(`duel:${duelId}`);
    });
    socket.on("leave-duel", (duelId: string) => {
      socket.leave(`duel:${duelId}`);
    });
    socket.on("join-duel-list", () => {
      socket.join("duel-list");
    });
  });

  return io;
}

export function emitDuelListUpdate(payload: unknown) {
  io?.to("duel-list").emit("duel-list-update", payload);
}

export function emitDuelUpdate(duelId: string, payload: unknown) {
  io?.to(`duel:${duelId}`).emit("duel-update", payload);
}
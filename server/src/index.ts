import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { createServer } from "node:http";
import rateLimit from "express-rate-limit";
import { env } from "./env";
import { initSocket } from "./socket";
import authRoutes from "./routes/auth";
import duelRoutes from "./routes/duels";
import adminRoutes from "./routes/admin";
import { ensureDir, getUploadRoot } from "./files";

const app = express();

app.use(
  cors({
    origin: env.CLIENT_ORIGIN,
    credentials: true
  })
);
app.use(express.json({ limit: "2mb" }));
app.use(cookieParser());

const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false
});

app.use("/api", apiLimiter);

app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

app.use("/api/auth", authRoutes);
app.use("/api/duels", duelRoutes);
app.use("/api/admin", adminRoutes);

const server = createServer(app);
initSocket(server);

await ensureDir(getUploadRoot());
await ensureDir(`${getUploadRoot()}/_tmp`);

server.listen(Number(env.PORT), () => {
  console.log(`Server listening on ${env.PORT}`);
});

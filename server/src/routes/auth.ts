import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db";
import { hashPassword, verifyPassword } from "../security";
import { signToken, setAuthCookie, clearAuthCookie, authRequired } from "../auth";
import jwt from "jsonwebtoken";
import { env } from "../env";

const router = Router();

const authSchema = z.object({
  username: z.string().min(3).max(32),
  password: z.string().min(6).max(64)
});

router.post("/register", async (req, res) => {
  const parsed = authSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid input" });
  }

  const { username, password } = parsed.data;
  const existing = await prisma.user.findUnique({ where: { username } });
  if (existing) {
    return res.status(409).json({ error: "Username already exists" });
  }

  const userCount = await prisma.user.count();
  const role = userCount === 0 ? "ADMIN" : "USER";

  const user = await prisma.user.create({
    data: {
      username,
      passwordHash: await hashPassword(password),
      role
    }
  });

  const token = signToken({ id: user.id, username: user.username, role: user.role });
  setAuthCookie(res, token);

  return res.json({ id: user.id, username: user.username, role: user.role });
});

router.post("/login", async (req, res) => {
  const parsed = authSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid input" });
  }

  const { username, password } = parsed.data;
  const user = await prisma.user.findUnique({ where: { username } });
  if (!user) {
    return res.status(401).json({ error: "Invalid credentials" });
  }

  const ok = await verifyPassword(password, user.passwordHash);
  if (!ok) {
    return res.status(401).json({ error: "Invalid credentials" });
  }

  const token = signToken({ id: user.id, username: user.username, role: user.role });
  setAuthCookie(res, token);
  return res.json({ id: user.id, username: user.username, role: user.role });
});

router.post("/logout", (_req, res) => {
  clearAuthCookie(res);
  return res.json({ ok: true });
});

router.get("/me", async (req, res) => {
  const token = req.cookies?.wdoj_token;
  if (!token) {
    return res.json({ user: null });
  }
  try {
    const payload = jwt.verify(token, env.JWT_SECRET) as {
      sub: string;
      username: string;
      role: string;
    };
    return res.json({ user: { id: payload.sub, username: payload.username, role: payload.role } });
  } catch {
    return res.json({ user: null });
  }
});

router.post("/change-password", authRequired, async (req, res) => {
  const schema = z.object({
    oldPassword: z.string().min(6).max(64),
    newPassword: z.string().min(6).max(64)
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid input" });
  }

  const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
  if (!user) {
    return res.status(404).json({ error: "Not found" });
  }

  const ok = await verifyPassword(parsed.data.oldPassword, user.passwordHash);
  if (!ok) {
    return res.status(401).json({ error: "Invalid credentials" });
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: await hashPassword(parsed.data.newPassword) }
  });

  return res.json({ ok: true });
});

export default router;

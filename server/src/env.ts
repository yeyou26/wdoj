import { z } from "zod";
import dotenv from "dotenv";

dotenv.config();

const envSchema = z.object({
  PORT: z.string().default("5178"),
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(1),
  CLIENT_ORIGIN: z.string().default("http://localhost:5173"),
  DEEPSEEK_API_KEY: z.string().min(1),
  UPLOAD_DIR: z.string().default("data/uploads")
});

export const env = envSchema.parse(process.env);
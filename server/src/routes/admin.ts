import { Router } from "express";
import { z } from "zod";
import { authRequired, adminOnly } from "../auth";
import { getConfig, updateConfig } from "../config";

const router = Router();

router.get("/config", authRequired, adminOnly, async (_req, res) => {
  const config = await getConfig();
  return res.json(config);
});

router.put("/config", authRequired, adminOnly, async (req, res) => {
  const schema = z.object({
    submissionLimitPerMinute: z.number().int().min(1).max(600).optional(),
    maxContentLength: z.number().int().min(50).max(5000).optional(),
    statusLabelUnsubmitted: z.string().min(1).max(20).optional(),
    statusLabelSubmitted: z.string().min(1).max(20).optional(),
    statusLabelJudging: z.string().min(1).max(20).optional(),
    statusLabelCorrect: z.string().min(1).max(20).optional(),
    statusLabelWrong: z.string().min(1).max(20).optional()
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid input" });
  }

  const config = await updateConfig(parsed.data);
  return res.json(config);
});

export default router;

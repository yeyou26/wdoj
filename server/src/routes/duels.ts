import { Router } from "express";
import multer from "multer";
import path from "node:path";
import fs from "node:fs/promises";
import { z } from "zod";
import { nanoid } from "nanoid";
import { prisma } from "../db";
import { authRequired } from "../auth";
import { computeTiming, getEffectiveStatus } from "../time";
import { convertDocxToMd } from "../pandoc";
import { extractAnswersFromMd, judgeAnswer } from "../deepseek";
import {
  parseAnswerKey,
  outlineFromAnswerKey,
  getBlankInputType,
  normalizeChoiceAnswer,
  type AnswerKey
} from "../answer";
import { duelFolder, ensureDir, getUploadRoot, moveFile } from "../files";
import { emitDuelListUpdate, emitDuelUpdate } from "../socket";
import { getConfig } from "../config";
import { hashPassword, verifyPassword } from "../security";

const router = Router();

const tempDir = path.join(getUploadRoot(), "_tmp");
const upload = multer({
  dest: tempDir,
  limits: { fileSize: 50 * 1024 * 1024 }
});

function parseIsoDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new Error("Invalid date");
  }
  return date;
}

function getStandardAnswer(answerKey: AnswerKey[], questionNumber: number, blankIndex: number) {
  const question = answerKey.find((item) => item.questionNumber === questionNumber);
  if (!question) {
    return null;
  }
  return question.blanks[blankIndex] ?? null;
}

function normalizeContent(value: string) {
  return value.trim();
}

router.get("/", async (_req, res) => {
  const duels = await prisma.duel.findMany({
    where: { isVisible: true },
    include: { creator: { select: { username: true } } },
    orderBy: { createdAt: "desc" }
  });

  const data = duels.map((duel) => ({
    id: duel.id,
    name: duel.name,
    creator: duel.creator.username,
    mode: duel.mode,
    status: getEffectiveStatus({
      isVisible: duel.isVisible,
      startAt: duel.startAt,
      endAt: duel.endAt
    }),
    startAt: duel.startAt,
    endAt: duel.endAt,
    durationMinutes: duel.durationMinutes,
    penaltyMinutes: duel.penaltyMinutes,
    hasPassword: duel.hasPassword
  }));

  return res.json(data);
});

router.post(
  "/",
  authRequired,
  upload.fields([
    { name: "pdf", maxCount: 1 },
    { name: "docx", maxCount: 1 }
  ]),
  async (req, res) => {
    try {
      const schema = z.object({
        name: z.string().min(2).max(80),
        password: z.string().max(64).optional().nullable(),
        mode: z.enum(["TIMED", "SPEED"]),
        penaltyMinutes: z.coerce.number().int().min(1).max(30).optional(),
        startAt: z.string(),
        endAt: z.string().optional().nullable(),
        durationMinutes: z.coerce.number().int().min(1).max(24 * 60).optional()
      });

      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid input" });
      }

      const files = req.files as Record<string, Express.Multer.File[]>;
      const pdfFile = files?.pdf?.[0];
      const docxFile = files?.docx?.[0];

      if (!pdfFile || !docxFile) {
        return res.status(400).json({ error: "PDF and DOCX are required" });
      }

        const startAt = parseIsoDate(parsed.data.startAt);
        const endAt = parsed.data.endAt ? parseIsoDate(parsed.data.endAt) : null;
        const timing = computeTiming({
          startAt,
          endAt,
          durationMinutes: parsed.data.durationMinutes
        });
        const now = Date.now();
        const maxOffsetMs = 30 * 24 * 60 * 60 * 1000;
        if (
          Math.abs(startAt.getTime() - now) > maxOffsetMs ||
          Math.abs(timing.endAt.getTime() - now) > maxOffsetMs
        ) {
          return res.status(400).json({ error: "Start/end time must be within 30 days" });
        }

      const duelId = nanoid();
      const duelDir = duelFolder(duelId);
      await ensureDir(duelDir);

      const pdfPath = path.join(duelDir, `problem${path.extname(pdfFile.originalname)}`);
      const docxPath = path.join(duelDir, `answers${path.extname(docxFile.originalname)}`);
      const mdPath = path.join(duelDir, "answers.md");

      await moveFile(pdfFile.path, pdfPath);
      await moveFile(docxFile.path, docxPath);

      await convertDocxToMd(docxPath, mdPath);
      const mdContent = await fs.readFile(mdPath, "utf8");
      const answerRaw = await extractAnswersFromMd(mdContent);
      const answerKey = parseAnswerKey(answerRaw);

      if (answerKey.length === 0) {
        return res.status(400).json({ error: "Failed to parse answers" });
      }

      const password = parsed.data.password?.trim() || null;
      const hasPassword = Boolean(password);
      const roomPasswordHash = password ? await hashPassword(password) : null;

      const duel = await prisma.duel.create({
        data: {
          id: duelId,
          name: parsed.data.name,
          creatorId: req.user!.id,
          mode: parsed.data.mode,
          startAt,
          endAt: timing.endAt,
          durationMinutes: timing.durationMinutes,
          penaltyMinutes: parsed.data.penaltyMinutes ?? 5,
          roomPasswordHash,
          hasPassword,
          pdfPath,
          docxPath,
          mdPath,
          pdfOriginalName: pdfFile.originalname,
          docxOriginalName: docxFile.originalname,
          answerRaw,
          answerKey,
          isVisible: true,
          status: "READY"
        }
      });

      emitDuelListUpdate({ id: duel.id });

      return res.json({
        id: duel.id,
        name: duel.name,
        status: getEffectiveStatus({
          isVisible: duel.isVisible,
          startAt: duel.startAt,
          endAt: duel.endAt
        })
      });
    } catch (error) {
      return res.status(500).json({ error: (error as Error).message });
    }
  }
);

router.get("/:id", authRequired, async (req, res) => {
  const duel = await prisma.duel.findUnique({
    where: { id: req.params.id },
    include: { creator: { select: { username: true } } }
  });
  if (!duel || !duel.isVisible) {
    return res.status(404).json({ error: "Not found" });
  }

  const status = getEffectiveStatus({
    isVisible: duel.isVisible,
    startAt: duel.startAt,
    endAt: duel.endAt
  });

  if (status === "ENDED") {
    await prisma.duelParticipant.updateMany({
      where: { duelId: duel.id, status: "ACTIVE" },
      data: { status: "EXITED", exitedAt: new Date() }
    });
  }

  const participant = await prisma.duelParticipant.findUnique({
    where: { duelId_userId: { duelId: duel.id, userId: req.user!.id } }
  });

  return res.json({
    duel: {
      id: duel.id,
      name: duel.name,
      creatorId: duel.creatorId,
      creator: duel.creator.username,
      mode: duel.mode,
      status,
      startAt: duel.startAt,
      endAt: duel.endAt,
      durationMinutes: duel.durationMinutes,
      penaltyMinutes: duel.penaltyMinutes,
      hasPassword: duel.hasPassword
    },
    participant: participant
      ? {
          status: participant.status,
          hasSubmitted: participant.hasSubmitted
        }
      : null,
    outline: outlineFromAnswerKey(duel.answerKey as AnswerKey[])
  });
});

router.delete("/:id", authRequired, async (req, res) => {
  const duel = await prisma.duel.findUnique({ where: { id: req.params.id } });
  if (!duel) {
    return res.status(404).json({ error: "Not found" });
  }
  if (req.user!.role !== "ADMIN" && duel.creatorId !== req.user!.id) {
    return res.status(403).json({ error: "Forbidden" });
  }

    await prisma.duel.update({
      where: { id: duel.id },
      data: { isVisible: false }
    });

    try {
      await fs.rm(duelFolder(duel.id), { recursive: true, force: true });
    } catch (error) {
      console.error("remove duel files failed", error);
    }

    emitDuelListUpdate({ id: duel.id, deleted: true });
    emitDuelUpdate(duel.id, { type: "deleted" });

    return res.json({ ok: true });
  });

router.post("/:id/join", authRequired, async (req, res) => {
  const duel = await prisma.duel.findUnique({ where: { id: req.params.id } });
  if (!duel || !duel.isVisible) {
    return res.status(404).json({ error: "Not found" });
  }

  if (duel.hasPassword) {
    const schema = z.object({ password: z.string().min(1) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Password required" });
    }
    const ok = await verifyPassword(parsed.data.password, duel.roomPasswordHash!);
    if (!ok) {
      return res.status(403).json({ error: "Invalid password" });
    }
  }

  const existing = await prisma.duelParticipant.findUnique({
    where: { duelId_userId: { duelId: duel.id, userId: req.user!.id } }
  });

  if (existing) {
    return res.json({ status: existing.status });
  }

  const participant = await prisma.duelParticipant.create({
    data: {
      duelId: duel.id,
      userId: req.user!.id
    }
  });

  emitDuelUpdate(duel.id, { type: "participant-join", userId: req.user!.id });

  return res.json({ status: participant.status });
});

router.get("/:id/participants", authRequired, async (req, res) => {
  const duel = await prisma.duel.findUnique({ where: { id: req.params.id } });
  if (!duel || !duel.isVisible) {
    return res.status(404).json({ error: "Not found" });
  }

  const participant = await prisma.duelParticipant.findUnique({
    where: { duelId_userId: { duelId: duel.id, userId: req.user!.id } }
  });
  if (!participant) {
    return res.status(403).json({ error: "Not joined" });
  }

  const status = getEffectiveStatus({
    isVisible: duel.isVisible,
    startAt: duel.startAt,
    endAt: duel.endAt
  });

  const canViewOthers =
    status === "ENDED" || participant.status === "EXITED" || duel.mode === "SPEED";

  if (!canViewOthers) {
    return res.json([
      { userId: req.user!.id, username: req.user!.username, status: participant.status }
    ]);
  }

  const participants = await prisma.duelParticipant.findMany({
    where: { duelId: duel.id },
    include: { user: { select: { username: true } } },
    orderBy: { joinedAt: "asc" }
  });

  return res.json(
    participants.map((item) => ({
      userId: item.userId,
      username: item.user.username,
      status: item.status
    }))
  );
});

router.post("/:id/exit", authRequired, async (req, res) => {
  const duel = await prisma.duel.findUnique({ where: { id: req.params.id } });
  if (!duel) {
    return res.status(404).json({ error: "Not found" });
  }

  const participant = await prisma.duelParticipant.findUnique({
    where: { duelId_userId: { duelId: duel.id, userId: req.user!.id } }
  });
  if (!participant) {
    return res.status(404).json({ error: "Not joined" });
  }
  if (participant.status === "EXITED") {
    return res.json({ status: participant.status });
  }

  const updated = await prisma.duelParticipant.update({
    where: { duelId_userId: { duelId: duel.id, userId: req.user!.id } },
    data: { status: "EXITED", exitedAt: new Date() }
  });

  emitDuelUpdate(duel.id, { type: "participant-exit", userId: req.user!.id });
  return res.json({ status: updated.status });
});

router.get("/:id/pdf", authRequired, async (req, res) => {
  const duel = await prisma.duel.findUnique({ where: { id: req.params.id } });
  if (!duel || !duel.isVisible) {
    return res.status(404).end();
  }

  const status = getEffectiveStatus({
    isVisible: duel.isVisible,
    startAt: duel.startAt,
    endAt: duel.endAt
  });

  if (status === "READY") {
    return res.status(403).end();
  }

  const participant = await prisma.duelParticipant.findUnique({
    where: { duelId_userId: { duelId: duel.id, userId: req.user!.id } }
  });
  if (!participant) {
    return res.status(403).end();
  }

  return res.download(duel.pdfPath, duel.pdfOriginalName);
});

router.get("/:id/docx", authRequired, async (req, res) => {
  const duel = await prisma.duel.findUnique({ where: { id: req.params.id } });
  if (!duel || !duel.isVisible) {
    return res.status(404).end();
  }

  const status = getEffectiveStatus({
    isVisible: duel.isVisible,
    startAt: duel.startAt,
    endAt: duel.endAt
  });

  const participant = await prisma.duelParticipant.findUnique({
    where: { duelId_userId: { duelId: duel.id, userId: req.user!.id } }
  });

  if (!participant) {
    return res.status(403).end();
  }

  if (status !== "ENDED" && participant.status !== "EXITED") {
    return res.status(403).end();
  }

  return res.download(duel.docxPath, duel.docxOriginalName);
});

router.get("/:id/card", authRequired, async (req, res) => {
  const duel = await prisma.duel.findUnique({ where: { id: req.params.id } });
  if (!duel || !duel.isVisible) {
    return res.status(404).json({ error: "Not found" });
  }

  const targetUserId = (req.query.userId as string) || req.user!.id;
  const participant = await prisma.duelParticipant.findUnique({
    where: { duelId_userId: { duelId: duel.id, userId: req.user!.id } }
  });
  if (!participant) {
    return res.status(403).json({ error: "Not joined" });
  }

  const status = getEffectiveStatus({
    isVisible: duel.isVisible,
    startAt: duel.startAt,
    endAt: duel.endAt
  });

  const isSelf = targetUserId === req.user!.id;
  const canViewOthers =
    status === "ENDED" || participant.status === "EXITED" || duel.mode === "SPEED";

  if (!isSelf && !canViewOthers) {
    return res.status(403).json({ error: "Not allowed" });
  }

  const targetParticipant = await prisma.duelParticipant.findUnique({
    where: { duelId_userId: { duelId: duel.id, userId: targetUserId } }
  });
  if (!targetParticipant) {
    return res.status(404).json({ error: "Target not joined" });
  }

  const submissions = await prisma.submission.findMany({
    where: { duelId: duel.id, userId: targetUserId },
    orderBy: { createdAt: "asc" }
  });

  const config = await getConfig();
  const statusLabels = {
    UNSUBMITTED: config.statusLabelUnsubmitted,
    SUBMITTED: config.statusLabelSubmitted,
    JUDGING: config.statusLabelJudging,
    CORRECT: config.statusLabelCorrect,
    WRONG: config.statusLabelWrong
  };

  const answerKey = duel.answerKey as AnswerKey[];
  const outline = outlineFromAnswerKey(answerKey);

    const answersByBlank = new Map<string, typeof submissions>();
    for (const submission of submissions) {
      const key = `${submission.questionNumber}-${submission.blankIndex}`;
      const list = answersByBlank.get(key) ?? [];
      list.push(submission);
      answersByBlank.set(key, list);
    }

    const questionMeta = outline.map((question) => {
      let wrongCount = 0;
      let solved = true;
      let solveTime: number | null = null;

      for (let blankIndex = 0; blankIndex < question.blankCount; blankIndex += 1) {
        const key = `${question.questionNumber}-${blankIndex}`;
        const list = answersByBlank.get(key) ?? [];
        const correct = list.find((item) => item.status === "CORRECT");
        const wrongBeforeCorrect = list.filter(
          (item) => item.status === "WRONG" && (!correct || item.createdAt < correct.createdAt)
        ).length;

        wrongCount += wrongBeforeCorrect;

        if (correct) {
          const timeSinceStart =
            (correct.createdAt.getTime() - duel.startAt.getTime()) / 60000;
          solveTime = Math.max(solveTime ?? 0, timeSinceStart);
        } else {
          solved = false;
        }
      }

      return {
        questionNumber: question.questionNumber,
        wrongCount,
        solvedAtMinutes: solved && solveTime !== null ? Math.round(solveTime) : null
      };
    });

    const blanks = outline.map((question) => {
      const blankList = Array.from({ length: question.blankCount }).map((_, index) => {
        const key = `${question.questionNumber}-${index}`;
      const list = answersByBlank.get(key) ?? [];
      const latest = list[list.length - 1];
      const standard = getStandardAnswer(answerKey, question.questionNumber, index);
      const inputType = standard ? getBlankInputType(standard) : "text";

      const submitted = list.length > 0;
      let statusLabel: string = "UNSUBMITTED";
      if (!submitted) {
        statusLabel = "UNSUBMITTED";
      } else if (latest.status === "PENDING") {
        statusLabel = "JUDGING";
      } else if (latest.status === "CORRECT") {
        statusLabel = "CORRECT";
      } else if (latest.status === "WRONG") {
        statusLabel = "WRONG";
      }

      if (duel.mode === "TIMED" && status === "RUNNING" && isSelf && participant.status === "ACTIVE") {
        statusLabel = submitted ? "SUBMITTED" : "UNSUBMITTED";
      }

      const showContent =
        status === "ENDED" ||
        participant.status === "EXITED" ||
        (isSelf && status === "RUNNING") ||
        (duel.mode === "SPEED" && status === "RUNNING" && isSelf);

      const submittedContent = showContent ? latest?.content ?? null : null;

      return {
        status: statusLabel,
        submittedContent,
        inputType,
        standardAnswer: status === "ENDED" || participant.status === "EXITED" ? standard : null
      };
    });

    return {
      questionNumber: question.questionNumber,
      blanks: blankList
    };
  });

    return res.json({
      targetUserId,
      isSelf,
      canSubmit: status === "RUNNING" && participant.status === "ACTIVE" && isSelf,
      showInputs: status === "RUNNING" && participant.status === "ACTIVE" && isSelf,
      blanks,
      questionMeta,
      statusLabels
    });
  });

router.post("/:id/submit", authRequired, async (req, res) => {
  const duel = await prisma.duel.findUnique({ where: { id: req.params.id } });
  if (!duel || !duel.isVisible) {
    return res.status(404).json({ error: "Not found" });
  }

  const participant = await prisma.duelParticipant.findUnique({
    where: { duelId_userId: { duelId: duel.id, userId: req.user!.id } }
  });
  if (!participant) {
    return res.status(403).json({ error: "Not joined" });
  }
  if (participant.status === "EXITED") {
    return res.status(403).json({ error: "Exited" });
  }

  const status = getEffectiveStatus({
    isVisible: duel.isVisible,
    startAt: duel.startAt,
    endAt: duel.endAt
  });
  if (status !== "RUNNING") {
    return res.status(403).json({ error: "Duel not running" });
  }

  const schema = z.object({
    questionNumber: z.number().int().min(1),
    blankIndex: z.number().int().min(0),
    content: z.string().min(1).max(5000)
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid input" });
  }

  const config = await getConfig();
  const contentLength = parsed.data.content.trim().length;
  if (contentLength > config.maxContentLength) {
    return res.status(400).json({ error: "Content too long" });
  }

  const oneMinuteAgo = new Date(Date.now() - 60_000);
  const submitCount = await prisma.submission.count({
    where: {
      userId: req.user!.id,
      createdAt: { gte: oneMinuteAgo }
    }
  });

  if (submitCount >= config.submissionLimitPerMinute) {
    return res.status(429).json({ error: "Too many requests" });
  }

  const answerKey = duel.answerKey as AnswerKey[];
  const standard = getStandardAnswer(
    answerKey,
    parsed.data.questionNumber,
    parsed.data.blankIndex
  );
  if (standard === null) {
    return res.status(400).json({ error: "Invalid question" });
  }

  const inputType = getBlankInputType(standard);
  const normalizedContent =
    inputType === "text"
      ? normalizeContent(parsed.data.content)
      : normalizeChoiceAnswer(parsed.data.content);

  if (inputType !== "text" && normalizedContent.length === 0) {
    return res.status(400).json({ error: "Invalid choice" });
  }

  const existingSubmissions = await prisma.submission.findMany({
    where: {
      duelId: duel.id,
      userId: req.user!.id,
      questionNumber: parsed.data.questionNumber,
      blankIndex: parsed.data.blankIndex
    },
    orderBy: { createdAt: "asc" }
  });

  const hasCorrect = existingSubmissions.some((item) => item.status === "CORRECT");

  if (duel.mode === "TIMED" && existingSubmissions.length > 0) {
    return res.status(403).json({ error: "Already submitted" });
  }

  if (duel.mode === "SPEED") {
    if (hasCorrect) {
      return res.status(403).json({ error: "Already solved" });
    }
  }

  const submission = await prisma.submission.create({
    data: {
      duelId: duel.id,
      userId: req.user!.id,
      questionNumber: parsed.data.questionNumber,
      blankIndex: parsed.data.blankIndex,
      content: normalizedContent,
      status: "PENDING"
    }
  });

  if (!participant.hasSubmitted) {
    await prisma.duelParticipant.update({
      where: { duelId_userId: { duelId: duel.id, userId: req.user!.id } },
      data: { hasSubmitted: true, firstSubmitAt: new Date() }
    });
  }

  emitDuelUpdate(duel.id, { type: "submission", userId: req.user!.id });

  void (async () => {
    try {
      const isCorrect =
        inputType === "text"
          ? await judgeAnswer(standard, submission.content)
          : normalizeChoiceAnswer(standard) === normalizeChoiceAnswer(submission.content);
      const updated = await prisma.submission.update({
        where: { id: submission.id },
        data: { status: isCorrect ? "CORRECT" : "WRONG", judgedAt: new Date() }
      });
      emitDuelUpdate(duel.id, {
        type: "judged",
        userId: req.user!.id,
        result: updated.status
      });
    } catch (error) {
      console.error("judge failed", error);
      await prisma.submission.update({
        where: { id: submission.id },
        data: { status: "WRONG", judgedAt: new Date() }
      });
      emitDuelUpdate(duel.id, { type: "judged", userId: req.user!.id, result: "WRONG" });
    }
  })();

  return res.json({
    id: submission.id,
    status: submission.status
  });
});

router.get("/:id/leaderboard", authRequired, async (req, res) => {
  const duel = await prisma.duel.findUnique({ where: { id: req.params.id } });
  if (!duel || !duel.isVisible) {
    return res.status(404).json({ error: "Not found" });
  }

    const status = getEffectiveStatus({
      isVisible: duel.isVisible,
      startAt: duel.startAt,
      endAt: duel.endAt
    });

    const participant = await prisma.duelParticipant.findUnique({
      where: { duelId_userId: { duelId: duel.id, userId: req.user!.id } }
    });
    if (!participant && status !== "ENDED") {
      return res.status(403).json({ error: "Not joined" });
    }

    if (duel.mode === "TIMED" && status === "RUNNING" && participant?.status === "ACTIVE") {
      return res.status(403).json({ error: "Not allowed" });
    }

    const participants = await prisma.duelParticipant.findMany({
      where: { duelId: duel.id },
      include: { user: { select: { username: true } } }
    });

    const submissions = await prisma.submission.findMany({
      where: { duelId: duel.id },
      orderBy: { createdAt: "asc" },
      include: { user: { select: { username: true } } }
    });

  const answerKey = duel.answerKey as AnswerKey[];
  const outline = outlineFromAnswerKey(answerKey);

    const users = new Map<
      string,
      {
        userId: string;
        username: string;
        submissions: typeof submissions;
      }
    >();

    for (const entry of participants) {
      users.set(entry.userId, {
        userId: entry.userId,
        username: entry.user.username,
        submissions: []
      });
    }

    for (const submission of submissions) {
      const entry = users.get(submission.userId) ?? {
        userId: submission.userId,
        username: submission.user.username,
        submissions: []
    };
    entry.submissions.push(submission);
    users.set(submission.userId, entry);
  }

  const rows = Array.from(users.values()).map((entry) => {
    const submissionsByBlank = new Map<string, typeof submissions>();
    for (const submission of entry.submissions) {
      const key = `${submission.questionNumber}-${submission.blankIndex}`;
      const list = submissionsByBlank.get(key) ?? [];
      list.push(submission);
      submissionsByBlank.set(key, list);
    }

    let correctBlanks = 0;
    let solvedQuestions = 0;
    let totalTimeMinutes = 0;

    for (const question of outline) {
      let questionSolved = true;
      let questionSolveTime: number | null = null;
      let questionPenalty = 0;

      for (let blankIndex = 0; blankIndex < question.blankCount; blankIndex += 1) {
        const key = `${question.questionNumber}-${blankIndex}`;
        const list = submissionsByBlank.get(key) ?? [];
        const correctSubmission = list.find((item) => item.status === "CORRECT");
        if (correctSubmission) {
          correctBlanks += 1;
          const timeSinceStart =
            (correctSubmission.createdAt.getTime() - duel.startAt.getTime()) / 60000;
          questionSolveTime = Math.max(questionSolveTime ?? 0, timeSinceStart);
          const wrongCount = list.filter(
            (item) => item.status === "WRONG" && item.createdAt < correctSubmission.createdAt
          ).length;
          questionPenalty += wrongCount;
        } else {
          questionSolved = false;
        }
      }

      if (duel.mode === "SPEED" && questionSolved && questionSolveTime !== null) {
        solvedQuestions += 1;
        totalTimeMinutes += Math.round(questionSolveTime + questionPenalty * duel.penaltyMinutes);
      }
    }

    return {
      userId: entry.userId,
      username: entry.username,
      correctBlanks,
      solvedQuestions,
      totalTimeMinutes
    };
  });

  const sorted = rows.sort((a, b) => {
    if (duel.mode === "SPEED") {
      if (b.solvedQuestions !== a.solvedQuestions) {
        return b.solvedQuestions - a.solvedQuestions;
      }
      return a.totalTimeMinutes - b.totalTimeMinutes;
    }
    return b.correctBlanks - a.correctBlanks;
  });

  return res.json(sorted);
});

export default router;

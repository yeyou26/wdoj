export function computeTiming(input: {
  startAt: Date;
  endAt?: Date | null;
  durationMinutes?: number | null;
}) {
  const { startAt, endAt, durationMinutes } = input;

  if (endAt && durationMinutes) {
    const computedEnd = new Date(startAt.getTime() + durationMinutes * 60_000);
    const diff = Math.abs(computedEnd.getTime() - endAt.getTime());
    if (diff > 1000) {
      throw new Error("End time does not match duration");
    }
    return { endAt, durationMinutes };
  }

  if (endAt) {
    const duration = Math.ceil((endAt.getTime() - startAt.getTime()) / 60_000);
    if (duration <= 0) {
      throw new Error("End time must be after start time");
    }
    return { endAt, durationMinutes: duration };
  }

  if (durationMinutes) {
    if (durationMinutes <= 0) {
      throw new Error("Duration must be positive");
    }
    const computedEnd = new Date(startAt.getTime() + durationMinutes * 60_000);
    return { endAt: computedEnd, durationMinutes };
  }

  throw new Error("Either endAt or durationMinutes is required");
}

export function getEffectiveStatus(input: {
  isVisible: boolean;
  startAt: Date;
  endAt: Date;
}) {
  if (!input.isVisible) {
    return "PREPARING" as const;
  }
  const now = Date.now();
  if (now < input.startAt.getTime()) {
    return "READY" as const;
  }
  if (now > input.endAt.getTime()) {
    return "ENDED" as const;
  }
  return "RUNNING" as const;
}
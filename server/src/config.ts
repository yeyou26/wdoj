import { prisma } from "./db";

const defaultStatusLabels = {
  statusLabelUnsubmitted: "未提交",
  statusLabelSubmitted: "已提交",
  statusLabelJudging: "判题中",
  statusLabelCorrect: "正确",
  statusLabelWrong: "错误"
};

const defaultLimits = {
  submissionLimitPerMinute: 100,
  maxContentLength: 1000
};

export async function getConfig() {
  let config = await prisma.appConfig.findUnique({ where: { id: 1 } });
  if (!config) {
    config = await prisma.appConfig.create({
      data: { id: 1, ...defaultLimits, ...defaultStatusLabels }
    });
  }
  return config;
}

export async function updateConfig(data: {
  submissionLimitPerMinute?: number;
  maxContentLength?: number;
  statusLabelUnsubmitted?: string;
  statusLabelSubmitted?: string;
  statusLabelJudging?: string;
  statusLabelCorrect?: string;
  statusLabelWrong?: string;
}) {
  await getConfig();
  return prisma.appConfig.update({
    where: { id: 1 },
    data
  });
}

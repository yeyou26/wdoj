-- AlterTable
ALTER TABLE "AppConfig" ADD COLUMN     "statusLabelCorrect" TEXT NOT NULL DEFAULT 'Correct',
ADD COLUMN     "statusLabelJudging" TEXT NOT NULL DEFAULT 'Judging',
ADD COLUMN     "statusLabelSubmitted" TEXT NOT NULL DEFAULT 'Submitted',
ADD COLUMN     "statusLabelUnsubmitted" TEXT NOT NULL DEFAULT 'Unsubmitted',
ADD COLUMN     "statusLabelWrong" TEXT NOT NULL DEFAULT 'Wrong';

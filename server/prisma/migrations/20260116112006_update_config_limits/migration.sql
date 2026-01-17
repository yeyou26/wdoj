/*
  Warnings:

  - You are about to drop the column `submissionCooldownSeconds` on the `AppConfig` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "AppConfig" DROP COLUMN "submissionCooldownSeconds",
ADD COLUMN     "maxContentLength" INTEGER NOT NULL DEFAULT 1000,
ADD COLUMN     "submissionLimitPerMinute" INTEGER NOT NULL DEFAULT 100;

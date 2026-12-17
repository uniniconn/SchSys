-- 任务级日期选择与每人最少可选天数
ALTER TABLE "tasks" ADD COLUMN "selectedDates" TEXT;
ALTER TABLE "tasks" ADD COLUMN "minDaysPerPerson" INTEGER;

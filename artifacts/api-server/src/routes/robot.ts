import { Router } from "express";
import { db, robotJobsTable, robotConfigTable } from "@workspace/db";
import { desc, eq, inArray, count } from "drizzle-orm";
import { DispatchRobotJobBody, SetAutoModeBody } from "@workspace/api-zod";

const router = Router();

async function getOrCreateConfig() {
  const rows = await db.select().from(robotConfigTable).limit(1);
  if (rows.length > 0) return rows[0];
  const [created] = await db.insert(robotConfigTable).values({ autoMode: false, autoTriggerLevel: 2 }).returning();
  return created;
}

async function getRobotState() {
  const config = await getOrCreateConfig();
  const activeJobs = await db.select().from(robotJobsTable).where(eq(robotJobsTable.status, "ACTIVE")).limit(1);
  const queuedCount = await db.select({ c: count() }).from(robotJobsTable).where(eq(robotJobsTable.status, "QUEUED"));
  const activeJobId = activeJobs.length > 0 ? activeJobs[0].id : null;
  const queued = Number(queuedCount[0]?.c ?? 0);
  const state = activeJobId ? "ACTIVE" : queued > 0 ? "QUEUED" : "IDLE";
  return { state, autoMode: config.autoMode, autoTriggerLevel: config.autoTriggerLevel, activeJobId, queuedCount: queued };
}

function formatJob(j: typeof robotJobsTable.$inferSelect) {
  return {
    id: j.id,
    predictionId: j.predictionId,
    status: j.status,
    pressureBar: j.pressureBar,
    columnId: j.columnId,
    triggeredBy: j.triggeredBy,
    foulingLevel: j.foulingLevel,
    notes: j.notes,
    cleaningEfficiency: j.cleaningEfficiency,
    startedAt: j.startedAt?.toISOString() ?? null,
    completedAt: j.completedAt?.toISOString() ?? null,
    createdAt: j.createdAt.toISOString(),
  };
}

router.get("/robot/status", async (_req, res) => {
  const status = await getRobotState();
  return res.json(status);
});

router.post("/robot/dispatch", async (req, res) => {
  const parseResult = DispatchRobotJobBody.safeParse(req.body);
  if (!parseResult.success) {
    return res.status(400).json({ error: "Invalid dispatch input" });
  }
  const { pressureBar, columnId, predictionId, foulingLevel, notes } = parseResult.data;

  const [job] = await db.insert(robotJobsTable).values({
    pressureBar,
    columnId,
    predictionId: predictionId ?? null,
    foulingLevel: foulingLevel ?? null,
    notes: notes ?? null,
    status: "QUEUED",
    triggeredBy: "MANUAL",
  }).returning();

  return res.json(formatJob(job));
});

router.get("/robot/jobs", async (_req, res) => {
  const jobs = await db.select().from(robotJobsTable).orderBy(desc(robotJobsTable.createdAt)).limit(50);
  return res.json(jobs.map(formatJob));
});

router.post("/robot/jobs/:id/advance", async (req, res) => {
  const id = Number(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "Invalid ID" });

  const rows = await db.select().from(robotJobsTable).where(eq(robotJobsTable.id, id));
  if (rows.length === 0) return res.status(404).json({ error: "Job not found" });

  const job = rows[0];
  let updates: Partial<typeof robotJobsTable.$inferInsert> = {};

  if (job.status === "QUEUED") {
    updates = { status: "ACTIVE", startedAt: new Date() };
  } else if (job.status === "ACTIVE") {
    const efficiency = parseFloat((92 + Math.random() * 7).toFixed(1));
    updates = { status: "COMPLETED", completedAt: new Date(), cleaningEfficiency: efficiency };
  } else {
    return res.status(400).json({ error: `Cannot advance job in status: ${job.status}` });
  }

  const [updated] = await db.update(robotJobsTable).set(updates).where(eq(robotJobsTable.id, id)).returning();
  return res.json(formatJob(updated));
});

router.post("/robot/jobs/:id/abort", async (req, res) => {
  const id = Number(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "Invalid ID" });

  const rows = await db.select().from(robotJobsTable).where(eq(robotJobsTable.id, id));
  if (rows.length === 0) return res.status(404).json({ error: "Job not found" });
  if (!inArray(robotJobsTable.status, ["QUEUED", "ACTIVE"])) {
    const job = rows[0];
    if (job.status !== "QUEUED" && job.status !== "ACTIVE") {
      return res.status(400).json({ error: `Cannot abort job in status: ${job.status}` });
    }
  }

  const [updated] = await db.update(robotJobsTable).set({ status: "ABORTED", completedAt: new Date() }).where(eq(robotJobsTable.id, id)).returning();
  return res.json(formatJob(updated));
});

router.post("/robot/auto-mode", async (req, res) => {
  const parseResult = SetAutoModeBody.safeParse(req.body);
  if (!parseResult.success) {
    return res.status(400).json({ error: "Invalid input" });
  }
  const { autoMode, autoTriggerLevel } = parseResult.data;

  const config = await getOrCreateConfig();
  await db.update(robotConfigTable).set({
    autoMode,
    autoTriggerLevel: autoTriggerLevel ?? config.autoTriggerLevel,
    updatedAt: new Date(),
  }).where(eq(robotConfigTable.id, config.id));

  const status = await getRobotState();
  return res.json(status);
});

export { getOrCreateConfig };
export default router;

import { Router } from "express";
import { db, robotJobsTable, robotMissionsTable, missionZonesTable } from "@workspace/db";
import { eq, asc } from "drizzle-orm";

const router = Router();

// Generate realistic fouling distribution for 10 zones based on overall fouling level
function generateZoneFouling(overallFoulingLevel: number): number[] {
  const zones: number[] = [];
  for (let i = 1; i <= 10; i++) {
    let rand = Math.random();
    let level: number;

    if (overallFoulingLevel === 0) {
      // Mostly clean, occasional light
      level = rand < 0.85 ? 0 : 1;
    } else if (overallFoulingLevel === 1) {
      // Medium fouling: mix of clean, light, medium
      if (rand < 0.25) level = 0;
      else if (rand < 0.65) level = 1;
      else if (rand < 0.90) level = 2;
      else level = 3;
    } else {
      // Heavy fouling: mostly medium/heavy
      if (rand < 0.10) level = 0;
      else if (rand < 0.30) level = 1;
      else if (rand < 0.60) level = 2;
      else level = 3;
    }
    zones.push(level);
  }
  return zones;
}

function computeMissionState(
  mission: typeof robotMissionsTable.$inferSelect,
  zones: (typeof missionZonesTable.$inferSelect)[]
) {
  const now = Date.now();
  const elapsed = now - mission.startedAt.getTime();

  const { enterMs, scanMsPerZone, cleanMsPerZone, exitMs, totalZones } = mission;

  // Determine which zones are fouled (level >= 1)
  const fouledZoneNums = zones.filter(z => z.foulingLevel >= 1).map(z => z.zoneNumber);

  // Timeline:
  // [0, enterMs) → ENTERING
  // [enterMs, enterMs + totalZones*scanMsPerZone) → SCANNING
  // [scanEnd, scanEnd + fouledZones*cleanMsPerZone) → CLEANING
  // [cleanEnd, cleanEnd + exitMs) → EXITING
  // After exitMs → COMPLETE

  const scanStart = enterMs;
  const scanDuration = totalZones * scanMsPerZone;
  const scanEnd = scanStart + scanDuration;
  const cleanDuration = fouledZoneNums.length * cleanMsPerZone;
  const cleanEnd = scanEnd + cleanDuration;
  const exitEnd = cleanEnd + exitMs;

  const totalDuration = exitEnd;
  const progressPct = Math.min(100, (elapsed / totalDuration) * 100);

  let phase = mission.phase;
  let robotZone: number | null = null;
  const updatedZones = zones.map(z => ({ ...z }));

  if (elapsed < scanStart) {
    phase = "ENTERING";
    robotZone = null;
  } else if (elapsed < scanEnd) {
    phase = "SCANNING";
    const scanElapsed = elapsed - scanStart;
    const currentScanZone = Math.min(totalZones, Math.floor(scanElapsed / scanMsPerZone) + 1);
    robotZone = currentScanZone;

    // Update zone statuses based on elapsed scan time
    for (const z of updatedZones) {
      if (z.zoneNumber < currentScanZone) {
        if (z.status === "PENDING" || z.status === "SCANNING") {
          z.status = z.foulingLevel >= 1 ? "FOULED" : "CLEAN";
        }
      } else if (z.zoneNumber === currentScanZone) {
        if (z.status === "PENDING") z.status = "SCANNING";
      }
    }
  } else if (elapsed < cleanEnd) {
    phase = "CLEANING";
    const cleanElapsed = elapsed - scanEnd;
    const currentCleanIdx = Math.floor(cleanElapsed / cleanMsPerZone);
    const currentCleanZoneNum = fouledZoneNums[currentCleanIdx] ?? null;
    robotZone = currentCleanZoneNum;

    // Mark all scanned zones appropriately
    for (const z of updatedZones) {
      if (z.status === "PENDING" || z.status === "SCANNING") {
        z.status = z.foulingLevel >= 1 ? "FOULED" : "CLEAN";
      }
    }

    // Update cleaning status
    for (let i = 0; i < fouledZoneNums.length; i++) {
      const zoneNum = fouledZoneNums[i];
      const zone = updatedZones.find(z => z.zoneNumber === zoneNum);
      if (!zone) continue;
      if (i < currentCleanIdx) {
        zone.status = "CLEANED";
      } else if (i === currentCleanIdx) {
        zone.status = "CLEANING";
      }
    }
  } else if (elapsed < exitEnd) {
    phase = "EXITING";
    robotZone = null;
    // All zones finalized
    for (const z of updatedZones) {
      if (z.status === "PENDING" || z.status === "SCANNING") {
        z.status = z.foulingLevel >= 1 ? "FOULED" : "CLEAN";
      }
      if (z.status === "FOULED" || z.status === "CLEANING") {
        z.status = "CLEANED";
      }
    }
  } else {
    phase = "COMPLETE";
    robotZone = null;
    for (const z of updatedZones) {
      z.status = z.foulingLevel >= 1 ? "CLEANED" : "CLEAN";
    }
  }

  const fouledZonesCount = zones.filter(z => z.foulingLevel >= 1).length;
  const cleanedZonesCount = updatedZones.filter(z => z.status === "CLEANED").length;

  return {
    missionId: mission.id,
    jobId: mission.jobId,
    phase,
    robotZone,
    elapsedMs: elapsed,
    progressPct: Math.round(progressPct * 10) / 10,
    zones: updatedZones.map(z => ({
      id: z.id,
      zoneNumber: z.zoneNumber,
      foulingLevel: z.foulingLevel,
      status: z.status,
      scannedAt: z.scannedAt?.toISOString() ?? null,
      cleanStartedAt: z.cleanStartedAt?.toISOString() ?? null,
      cleanedAt: z.cleanedAt?.toISOString() ?? null,
    })),
    fouledZones: fouledZonesCount,
    cleanedZones: cleanedZonesCount,
    startedAt: mission.startedAt.toISOString(),
    completedAt: mission.completedAt?.toISOString() ?? null,
  };
}

router.post("/robot/jobs/:id/mission/start", async (req, res) => {
  const jobId = Number(req.params.id);
  if (isNaN(jobId)) return res.status(400).json({ error: "Invalid ID" });

  const jobs = await db.select().from(robotJobsTable).where(eq(robotJobsTable.id, jobId));
  if (jobs.length === 0) return res.status(404).json({ error: "Job not found" });
  const job = jobs[0];

  // Check if mission already exists
  const existing = await db.select().from(robotMissionsTable).where(eq(robotMissionsTable.jobId, jobId));
  if (existing.length > 0) {
    const zones = await db.select().from(missionZonesTable)
      .where(eq(missionZonesTable.missionId, existing[0].id))
      .orderBy(asc(missionZonesTable.zoneNumber));
    return res.json(computeMissionState(existing[0], zones));
  }

  // Activate the job if not already
  if (job.status === "QUEUED" || job.status === "ACTIVE") {
    await db.update(robotJobsTable).set({ status: "ACTIVE", startedAt: new Date() })
      .where(eq(robotJobsTable.id, jobId));
  }

  // Generate zone fouling pattern based on job's fouling level
  const foulingDistribution = generateZoneFouling(job.foulingLevel ?? 2);

  // Create mission
  const [mission] = await db.insert(robotMissionsTable).values({
    jobId,
    totalZones: 10,
    scanMsPerZone: 3500,
    cleanMsPerZone: 5000,
    enterMs: 3000,
    exitMs: 3000,
    phase: "ENTERING",
  }).returning();

  // Create zone records
  for (let i = 0; i < 10; i++) {
    await db.insert(missionZonesTable).values({
      missionId: mission.id,
      zoneNumber: i + 1,
      foulingLevel: foulingDistribution[i],
      status: "PENDING",
    });
  }

  const zones = await db.select().from(missionZonesTable)
    .where(eq(missionZonesTable.missionId, mission.id))
    .orderBy(asc(missionZonesTable.zoneNumber));

  return res.json(computeMissionState(mission, zones));
});

router.get("/robot/jobs/:id/mission", async (req, res) => {
  const jobId = Number(req.params.id);
  if (isNaN(jobId)) return res.status(400).json({ error: "Invalid ID" });

  const missions = await db.select().from(robotMissionsTable).where(eq(robotMissionsTable.jobId, jobId));
  if (missions.length === 0) return res.status(404).json({ error: "Mission not started" });

  const mission = missions[0];
  const zones = await db.select().from(missionZonesTable)
    .where(eq(missionZonesTable.missionId, mission.id))
    .orderBy(asc(missionZonesTable.zoneNumber));

  const state = computeMissionState(mission, zones);

  // If mission just completed, update job and mission records
  if (state.phase === "COMPLETE" && !mission.completedAt) {
    const efficiency = parseFloat((92 + Math.random() * 7).toFixed(1));
    await db.update(robotMissionsTable).set({ phase: "COMPLETE", completedAt: new Date() })
      .where(eq(robotMissionsTable.id, mission.id));
    await db.update(robotJobsTable).set({
      status: "COMPLETED",
      completedAt: new Date(),
      cleaningEfficiency: efficiency,
    }).where(eq(robotJobsTable.id, jobId));
  }

  return res.json(state);
});

export default router;

import { Router } from "express";
import { db, predictionsTable, robotJobsTable, robotConfigTable } from "@workspace/db";
import { desc, eq, count, avg, sql } from "drizzle-orm";
import { PredictFoulingBody, DeletePredictionParams } from "@workspace/api-zod";
import { rfPredict } from "../ml/randomForest.js";

const router = Router();

function predictFouling(input: {
  pressureDrop: number;
  temperature: number;
  flowRate: number;
  operatingHours: number;
  productionRate: number;
}): { foulingLevel: number; severity: string; confidence: number; recommendation: string; hydroPressure: number | null; cleaningRequired: boolean; estimatedDowntime: string | null } {

  // ── Random Forest inference ──────────────────────────────────────────────
  const rf = rfPredict(input);
  const { foulingLevel, probabilities, confidence } = rf;

  // ── Map class → clinical output ──────────────────────────────────────────
  const [pClean, pMedium, pHeavy] = probabilities;

  let severity: string;
  let recommendation: string;
  let hydroPressure: number | null = null;
  let cleaningRequired: boolean;
  let estimatedDowntime: string | null = null;

  if (foulingLevel === 2) {
    severity = "HEAVY";
    cleaningRequired = true;
    hydroPressure = 1500;
    recommendation =
      `Random Forest detected heavy fouling (${(pHeavy * 100).toFixed(0)}% class probability). ` +
      "Initiate immediate hydrojet cleaning at 1500 bar. Production should be halted until cleaning cycle is complete.";
    estimatedDowntime = "4–6 hours";
  } else if (foulingLevel === 1) {
    severity = "MEDIUM";
    cleaningRequired = true;
    hydroPressure = 1200;
    recommendation =
      `Random Forest detected medium fouling (${(pMedium * 100).toFixed(0)}% class probability). ` +
      "Schedule hydrojet cleaning at 1200 bar within 24 hours. Monitor production rate closely.";
    estimatedDowntime = "2–3 hours";
  } else {
    severity = "CLEAN";
    cleaningRequired = false;
    hydroPressure = null;
    recommendation =
      `Random Forest classified column as clean (${(pClean * 100).toFixed(0)}% class probability). ` +
      "No cleaning required. Continue standard monitoring schedule.";
    estimatedDowntime = null;
  }

  return { foulingLevel, severity, confidence, recommendation, hydroPressure, cleaningRequired, estimatedDowntime };
}

router.post("/predict", async (req, res) => {
  const parseResult = PredictFoulingBody.safeParse(req.body);
  if (!parseResult.success) {
    return res.status(400).json({ error: "Invalid sensor input" });
  }

  const input = parseResult.data;
  const prediction = predictFouling({
    pressureDrop: input.pressureDrop,
    temperature: input.temperature,
    flowRate: input.flowRate,
    operatingHours: input.operatingHours,
    productionRate: input.productionRate,
  });

  const [record] = await db.insert(predictionsTable).values({
    pressureDrop: input.pressureDrop,
    temperature: input.temperature,
    flowRate: input.flowRate,
    operatingHours: input.operatingHours,
    productionRate: input.productionRate,
    foulingLevel: prediction.foulingLevel,
    severity: prediction.severity,
    confidence: prediction.confidence,
    recommendation: prediction.recommendation,
    hydroPressure: prediction.hydroPressure,
    cleaningRequired: prediction.cleaningRequired,
    estimatedDowntime: prediction.estimatedDowntime,
  }).returning();

  // Auto-dispatch robot job if auto mode is enabled and severity meets threshold
  if (prediction.cleaningRequired && prediction.hydroPressure) {
    const configRows = await db.select().from(robotConfigTable).limit(1);
    if (configRows.length > 0) {
      const config = configRows[0];
      const shouldAutoDispatch =
        config.autoMode &&
        ((config.autoTriggerLevel === 1 && prediction.foulingLevel >= 1) ||
         (config.autoTriggerLevel === 2 && prediction.foulingLevel >= 2));
      if (shouldAutoDispatch) {
        await db.insert(robotJobsTable).values({
          predictionId: record.id,
          pressureBar: prediction.hydroPressure,
          columnId: "UNIT_04",
          foulingLevel: prediction.foulingLevel,
          status: "QUEUED",
          triggeredBy: "AUTO",
          notes: `Auto-dispatched: ${prediction.severity} fouling detected (${prediction.confidence}% confidence)`,
        });
      }
    }
  }

  return res.json({
    id: record.id,
    foulingLevel: prediction.foulingLevel,
    severity: prediction.severity,
    confidence: prediction.confidence,
    recommendation: prediction.recommendation,
    hydroPressure: prediction.hydroPressure,
    cleaningRequired: prediction.cleaningRequired,
    estimatedDowntime: prediction.estimatedDowntime,
    sensorInput: {
      pressureDrop: input.pressureDrop,
      temperature: input.temperature,
      flowRate: input.flowRate,
      operatingHours: input.operatingHours,
      productionRate: input.productionRate,
    },
  });
});

router.get("/history", async (_req, res) => {
  const records = await db.select().from(predictionsTable).orderBy(desc(predictionsTable.createdAt)).limit(100);
  return res.json(records.map(r => ({
    id: r.id,
    foulingLevel: r.foulingLevel,
    severity: r.severity,
    confidence: r.confidence,
    recommendation: r.recommendation,
    hydroPressure: r.hydroPressure,
    cleaningRequired: r.cleaningRequired,
    estimatedDowntime: r.estimatedDowntime,
    createdAt: r.createdAt.toISOString(),
    pressureDrop: r.pressureDrop,
    temperature: r.temperature,
    flowRate: r.flowRate,
    operatingHours: r.operatingHours,
    productionRate: r.productionRate,
  })));
});

router.delete("/history/:id", async (req, res) => {
  const parseResult = DeletePredictionParams.safeParse({ id: Number(req.params.id) });
  if (!parseResult.success) {
    return res.status(400).json({ error: "Invalid ID" });
  }

  const { id } = parseResult.data;
  const deleted = await db.delete(predictionsTable).where(eq(predictionsTable.id, id)).returning();
  if (deleted.length === 0) {
    return res.status(404).json({ error: "Record not found" });
  }

  return res.json({ success: true });
});

router.get("/stats", async (_req, res) => {
  const rows = await db.select({
    total: count(),
    avgConfidence: avg(predictionsTable.confidence),
    cleanCount: sql<number>`sum(case when ${predictionsTable.foulingLevel} = 0 then 1 else 0 end)`,
    mediumCount: sql<number>`sum(case when ${predictionsTable.foulingLevel} = 1 then 1 else 0 end)`,
    heavyCount: sql<number>`sum(case when ${predictionsTable.foulingLevel} = 2 then 1 else 0 end)`,
  }).from(predictionsTable);

  const row = rows[0];
  const total = Number(row.total) || 0;
  const clean = Number(row.cleanCount) || 0;
  const medium = Number(row.mediumCount) || 0;
  const heavy = Number(row.heavyCount) || 0;
  const avgConf = Number(row.avgConfidence) || 0;

  return res.json({
    total,
    clean,
    medium,
    heavy,
    cleanRate: total > 0 ? Math.round((clean / total) * 100) : 0,
    mediumRate: total > 0 ? Math.round((medium / total) * 100) : 0,
    heavyRate: total > 0 ? Math.round((heavy / total) * 100) : 0,
    avgConfidence: Math.round(avgConf * 10) / 10,
  });
});

export default router;

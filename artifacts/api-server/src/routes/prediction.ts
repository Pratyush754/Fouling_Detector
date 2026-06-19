import { Router } from "express";
import { db, predictionsTable, robotJobsTable, robotConfigTable } from "@workspace/db";
import { desc, eq, count, avg, sql } from "drizzle-orm";
import { PredictFoulingBody, DeletePredictionParams } from "@workspace/api-zod";

const router = Router();

function predictFouling(input: {
  pressureDrop: number;
  temperature: number;
  flowRate: number;
  operatingHours: number;
  productionRate: number;
}): { foulingLevel: number; severity: string; confidence: number; recommendation: string; hydroPressure: number | null; cleaningRequired: boolean; estimatedDowntime: string | null } {
  const { pressureDrop, temperature, flowRate, operatingHours, productionRate } = input;

  let score = 0;
  let factors = 0;

  // Pressure drop scoring (higher = more fouling)
  if (pressureDrop > 0.8) { score += 3; factors++; }
  else if (pressureDrop > 0.5) { score += 2; factors++; }
  else if (pressureDrop > 0.3) { score += 1; factors++; }
  else { factors++; }

  // Temperature scoring (high temp accelerates fouling)
  if (temperature > 65) { score += 3; factors++; }
  else if (temperature > 55) { score += 2; factors++; }
  else if (temperature > 45) { score += 1; factors++; }
  else { factors++; }

  // Flow rate scoring (low flow = more fouling)
  if (flowRate < 60) { score += 3; factors++; }
  else if (flowRate < 75) { score += 2; factors++; }
  else if (flowRate < 85) { score += 1; factors++; }
  else { factors++; }

  // Operating hours scoring (more hours = more fouling)
  if (operatingHours > 300) { score += 3; factors++; }
  else if (operatingHours > 200) { score += 2; factors++; }
  else if (operatingHours > 150) { score += 1; factors++; }
  else { factors++; }

  // Production rate scoring (lower rate may indicate fouling)
  if (productionRate < 60) { score += 3; factors++; }
  else if (productionRate < 75) { score += 2; factors++; }
  else if (productionRate < 85) { score += 1; factors++; }
  else { factors++; }

  const maxScore = factors * 3;
  const normalizedScore = score / maxScore;
  const confidence = Math.min(95, Math.max(55, Math.round(60 + normalizedScore * 35)));

  let foulingLevel: number;
  let severity: string;
  let recommendation: string;
  let hydroPressure: number | null = null;
  let cleaningRequired: boolean;
  let estimatedDowntime: string | null = null;

  if (normalizedScore >= 0.6) {
    foulingLevel = 2;
    severity = "HEAVY";
    cleaningRequired = true;
    hydroPressure = 1500;
    recommendation = "Heavy fouling detected. Initiate immediate hydrojet cleaning at 1500 bar. Production should be halted until cleaning cycle is complete.";
    estimatedDowntime = "4–6 hours";
  } else if (normalizedScore >= 0.35) {
    foulingLevel = 1;
    severity = "MEDIUM";
    cleaningRequired = true;
    hydroPressure = 1200;
    recommendation = "Medium fouling detected. Schedule cleaning within 24 hours. Hydrojet cleaning at 1200 bar recommended. Monitor production rate closely.";
    estimatedDowntime = "2–3 hours";
  } else {
    foulingLevel = 0;
    severity = "CLEAN";
    cleaningRequired = false;
    hydroPressure = null;
    recommendation = "Column is operating within normal parameters. No cleaning required. Continue standard monitoring schedule.";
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

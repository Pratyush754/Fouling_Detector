import { pgTable, serial, real, integer, text, boolean, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const predictionsTable = pgTable("predictions", {
  id: serial("id").primaryKey(),
  pressureDrop: real("pressure_drop").notNull(),
  temperature: real("temperature").notNull(),
  flowRate: real("flow_rate").notNull(),
  operatingHours: real("operating_hours").notNull(),
  productionRate: real("production_rate").notNull(),
  foulingLevel: integer("fouling_level").notNull(),
  severity: text("severity").notNull(),
  confidence: real("confidence").notNull(),
  recommendation: text("recommendation").notNull(),
  hydroPressure: integer("hydro_pressure"),
  cleaningRequired: boolean("cleaning_required").notNull(),
  estimatedDowntime: text("estimated_downtime"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertPredictionSchema = createInsertSchema(predictionsTable).omit({ id: true, createdAt: true });
export type InsertPrediction = z.infer<typeof insertPredictionSchema>;
export type Prediction = typeof predictionsTable.$inferSelect;

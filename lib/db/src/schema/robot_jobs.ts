import { pgTable, serial, integer, text, real, timestamp, boolean } from "drizzle-orm/pg-core";
import { predictionsTable } from "./predictions";

export const robotJobsTable = pgTable("robot_jobs", {
  id: serial("id").primaryKey(),
  predictionId: integer("prediction_id").references(() => predictionsTable.id, { onDelete: "set null" }),
  status: text("status").notNull().default("QUEUED"), // QUEUED | ACTIVE | COMPLETED | ABORTED
  pressureBar: integer("pressure_bar").notNull(),
  columnId: text("column_id").notNull().default("UNIT_04"),
  triggeredBy: text("triggered_by").notNull().default("MANUAL"), // MANUAL | AUTO
  foulingLevel: integer("fouling_level"),
  notes: text("notes"),
  cleaningEfficiency: real("cleaning_efficiency"),
  startedAt: timestamp("started_at"),
  completedAt: timestamp("completed_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type RobotJob = typeof robotJobsTable.$inferSelect;

export const robotConfigTable = pgTable("robot_config", {
  id: serial("id").primaryKey(),
  autoMode: boolean("auto_mode").notNull().default(false),
  autoTriggerLevel: integer("auto_trigger_level").notNull().default(2), // 1=medium+, 2=heavy only
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export type RobotConfig = typeof robotConfigTable.$inferSelect;

import { pgTable, serial, integer, text, timestamp, real, boolean } from "drizzle-orm/pg-core";
import { robotJobsTable } from "./robot_jobs";

export const robotMissionsTable = pgTable("robot_missions", {
  id: serial("id").primaryKey(),
  jobId: integer("job_id").references(() => robotJobsTable.id, { onDelete: "cascade" }).notNull(),
  totalZones: integer("total_zones").notNull().default(10),
  scanMsPerZone: integer("scan_ms_per_zone").notNull().default(3500),
  cleanMsPerZone: integer("clean_ms_per_zone").notNull().default(5000),
  enterMs: integer("enter_ms").notNull().default(3000),
  exitMs: integer("exit_ms").notNull().default(3000),
  phase: text("phase").notNull().default("ENTERING"), // ENTERING|SCANNING|CLEANING|EXITING|COMPLETE
  startedAt: timestamp("started_at").defaultNow().notNull(),
  completedAt: timestamp("completed_at"),
});

export const missionZonesTable = pgTable("mission_zones", {
  id: serial("id").primaryKey(),
  missionId: integer("mission_id").references(() => robotMissionsTable.id, { onDelete: "cascade" }).notNull(),
  zoneNumber: integer("zone_number").notNull(), // 1 = top, 10 = bottom
  foulingLevel: integer("fouling_level").notNull().default(0), // 0=clean,1=light,2=medium,3=heavy
  status: text("status").notNull().default("PENDING"), // PENDING|SCANNING|CLEAN|FOULED|CLEANING|CLEANED
  scannedAt: timestamp("scanned_at"),
  cleanStartedAt: timestamp("clean_started_at"),
  cleanedAt: timestamp("cleaned_at"),
});

export type RobotMission = typeof robotMissionsTable.$inferSelect;
export type MissionZone = typeof missionZonesTable.$inferSelect;

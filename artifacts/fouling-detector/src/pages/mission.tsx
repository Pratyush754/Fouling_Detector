import { useState, useEffect, useRef, lazy, Suspense, Component } from "react";
import type { ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useGetRobotJobs,
  useGetMissionState,
  useStartMission,
  getGetMissionStateQueryKey,
  getGetRobotJobsQueryKey,
} from "@workspace/api-client-react";
import type { MissionState, RobotJob } from "@workspace/api-client-react";

import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Progress } from "@/components/ui/progress";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Radio, Play, CheckCircle2, Crosshair, Target, Timer, Loader2,
  Box, LayoutTemplate, FileBarChart2, Droplets, ShieldCheck, Zap, Clock,
  FlaskConical,
} from "lucide-react";

const ColumnScene3D = lazy(() => import("@/components/ColumnScene3D"));

// ─── WebGL detection ──────────────────────────────────────────────────────────
function detectWebGL(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return !!(
      canvas.getContext("webgl2") ??
      canvas.getContext("webgl") ??
      canvas.getContext("experimental-webgl")
    );
  } catch {
    return false;
  }
}

// ─── Error boundary for 3D scene ─────────────────────────────────────────────
class Scene3DBoundary extends Component<
  { children: ReactNode; onFallback: () => void },
  { crashed: boolean }
> {
  constructor(props: { children: ReactNode; onFallback: () => void }) {
    super(props);
    this.state = { crashed: false };
  }
  static getDerivedStateFromError() { return { crashed: true }; }
  componentDidCatch() { this.props.onFallback(); }
  render() {
    if (this.state.crashed) return null;
    return this.props.children;
  }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
const formatTime = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60).toString().padStart(2, "0")}:${(s % 60).toString().padStart(2, "0")}`;
};

function getPhaseBadge(phase: string) {
  const cls: Record<string, string> = {
    ENTERING: "bg-slate-600 text-white",
    SCANNING: "bg-blue-600 text-white animate-pulse",
    CLEANING: "bg-cyan-500 text-white animate-pulse",
    EXITING:  "bg-amber-500 text-white",
    COMPLETE: "bg-green-600 text-white",
  };
  return <Badge className={`font-mono text-xs ${cls[phase] ?? "bg-muted text-muted-foreground"}`}>{phase}</Badge>;
}

function FoulingDots({ level }: { level: number }) {
  return (
    <span className="flex">
      {Array.from({ length: 3 }, (_, i) => (
        <span key={i} className={i < level ? "text-amber-500" : "text-muted-foreground opacity-20"}>●</span>
      ))}
    </span>
  );
}

// ─── Mission timing (must match backend constants) ────────────────────────────
const ENTER_MS        = 3000;
const SCAN_MS_PER_ZONE = 3500;
const TOTAL_SCAN_MS   = SCAN_MS_PER_ZONE * 10; // 35 000 ms

/**
 * Compute continuous robot position (% from top of column) from elapsed time.
 * No zone-snapping: position interpolates smoothly within every phase.
 *   ENTERING  → -14% … 0%   (robot slides in from above)
 *   SCANNING  →  0%  … 97%  (robot sweeps top-to-bottom continuously)
 *   CLEANING  → center of robotZone (CSS transition handles inter-zone travel)
 *   EXITING   →  97% … -14% (robot exits back through top pipe)
 */
function continuousTop(
  phase: string,
  elapsedMs: number,
  robotZone: number | null,
): string {
  if (phase === "ENTERING") {
    const frac = Math.min(1, Math.max(0, elapsedMs / ENTER_MS));
    return `${(-14 + frac * 14).toFixed(2)}%`;           // -14% → 0%
  }
  if (phase === "SCANNING") {
    const scanElapsed = Math.max(0, elapsedMs - ENTER_MS);
    const frac = Math.min(1, scanElapsed / TOTAL_SCAN_MS);
    return `${(frac * 97).toFixed(2)}%`;                  // 0% → 97%
  }
  if (phase === "CLEANING" && robotZone !== null) {
    // Snap to the center of the fouled zone being cleaned.
    // CSS transition on the element provides smooth inter-zone travel.
    return `${((robotZone - 1) * 10 + 5).toFixed(1)}%`;
  }
  if (phase === "EXITING") {
    return "-14%";   // animate back up (CSS transition handles it)
  }
  return "-14%";
}

// ─── 2D Column ────────────────────────────────────────────────────────────────
function Column2D({ zones, phase, robotZone, elapsedMs }: {
  zones: MissionState["zones"];
  phase: string;
  robotZone: number | null;
  elapsedMs: number;
}) {
  // ── 60 fps smooth position via requestAnimationFrame ──────────────────────
  // The server sends elapsedMs every ~500 ms. Instead of snapping the robot to
  // the new position every half-second, we record the client time when the
  // server value arrived, then extrapolate locally at 60 fps so motion is
  // perfectly fluid with no CSS-transition fighting.
  const baseRef = useRef<{ elapsedMs: number; receivedAt: number }>({ elapsedMs: 0, receivedAt: Date.now() });
  const [smoothTop, setSmoothTop] = useState("-14%");
  const rafRef = useRef<number>(0);

  // Update the base whenever server sends a new value
  useEffect(() => {
    baseRef.current = { elapsedMs, receivedAt: Date.now() };
  }, [elapsedMs]);

  // rAF loop — runs for ENTERING and SCANNING; for others a single frame is enough
  useEffect(() => {
    const tick = () => {
      const { elapsedMs: base, receivedAt } = baseRef.current;
      const live = base + (Date.now() - receivedAt);
      setSmoothTop(continuousTop(phase, live, robotZone));
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, [phase, robotZone]);

  // For CLEANING, add a CSS transition so inter-zone travel looks physical
  const markerTransition = phase === "CLEANING" ? "transition-[top] duration-[800ms] ease-in-out" : "";

  const zoneBg = (status: string) => {
    switch (status) {
      case "SCANNING": return "bg-blue-900/60 animate-pulse";
      case "CLEAN":    return "bg-green-900/40";
      case "FOULED":   return "bg-amber-800/50";
      case "CLEANING": return "bg-cyan-900/70";
      case "CLEANED":  return "bg-green-700/40";
      default:         return "bg-gray-900/50";
    }
  };

  return (
    <div className="flex flex-col items-center justify-center h-full py-6">
      <div className="relative w-44 h-[480px] border-4 border-gray-600 rounded-sm bg-gray-950 flex flex-col overflow-visible">
        {Array.from({ length: 10 }, (_, i) => {
          const zn = i + 1;
          const z = zones.find(x => x.zoneNumber === zn);
          return (
            <div key={zn}
              className={`flex-1 w-full border-b border-gray-700 last:border-b-0 relative flex items-center transition-colors duration-500 ${zoneBg(z?.status ?? "PENDING")}`}
            >
              <span className="font-mono text-[10px] text-white/40 absolute left-2">Z{zn}</span>
              {z && z.foulingLevel > 0 && z.status === "FOULED" && (
                <div className="absolute right-2"><FoulingDots level={z.foulingLevel} /></div>
              )}
            </div>
          );
        })}
        {/* Robot marker – position driven by 60 fps rAF loop, no CSS transition during scan */}
        {phase !== "COMPLETE" && (
          <div className={`absolute left-1/2 -translate-x-1/2 -translate-y-1/2 z-20 ${markerTransition}`} style={{ top: smoothTop }}>
            <div className={`w-20 h-7 rounded border-2 flex items-center justify-center gap-1 shadow-lg font-mono text-[9px] font-black text-zinc-900
              ${phase === "SCANNING" ? "bg-blue-200 border-blue-500 shadow-blue-500/40" :
                phase === "CLEANING" ? "bg-cyan-200 border-cyan-500 shadow-cyan-500/40" :
                "bg-zinc-200 border-zinc-400"}`}>
              ROBOT
              {phase === "CLEANING" && <span className="text-cyan-700 animate-pulse ml-0.5">JET</span>}
            </div>
          </div>
        )}
      </div>
      <div className="mt-6 bg-black/60 border border-border rounded px-5 py-2.5 text-center w-64">
        <div className="font-mono text-[9px] text-muted-foreground uppercase tracking-widest mb-1">MISSION PHASE</div>
        <div className="font-mono font-bold text-sm text-primary">
          {phase === "ENTERING" && "ENTERING COLUMN"}
          {phase === "SCANNING" && `SCANNING ZONE ${robotZone ?? "—"} / 10`}
          {phase === "CLEANING" && `JETTING ZONE ${robotZone ?? "—"}`}
          {phase === "EXITING"  && "EXITING COLUMN"}
          {phase === "COMPLETE" && "MISSION COMPLETE ✓"}
          {(!phase || phase === "PENDING") && "AWAITING LAUNCH"}
        </div>
      </div>
    </div>
  );
}

// ─── Completion Report ────────────────────────────────────────────────────────
function CompletionReport({ open, onClose, onNewMission, mission, job, elapsedMs }: {
  open: boolean;
  onClose: () => void;
  onNewMission: () => void;
  mission: MissionState;
  job: RobotJob | undefined;
  elapsedMs: number;
}) {
  const cleaned    = mission.zones.filter(z => z.status === "CLEANED").length;
  const alreadyOk  = mission.zones.filter(z => z.status === "CLEAN").length;
  const efficiency = job?.cleaningEfficiency ?? 95.4;

  return (
    <Dialog open={open} onOpenChange={v => !v && onClose()}>
      <DialogContent className="max-w-3xl bg-[#0d1117] border-green-500/30 shadow-[0_0_60px_rgba(22,163,74,0.15)] max-h-[90vh] overflow-y-auto">
        <DialogHeader className="border-b border-border pb-4">
          <DialogTitle className="font-mono text-xl uppercase tracking-widest text-green-400 flex items-center gap-3">
            <ShieldCheck className="w-6 h-6" />
            Mission Completion Report
          </DialogTitle>
          <p className="font-mono text-xs text-muted-foreground mt-1">
            MISSION ID: M-{mission.missionId} &nbsp;|&nbsp; JOB #{mission.jobId} &nbsp;|&nbsp; COLUMN: {job?.columnId ?? "UNIT_04"}
          </p>
        </DialogHeader>

        {/* KPIs */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-2">
          {[
            { label: "FOULED ZONES",   value: mission.fouledZones, color: "text-amber-400", icon: <Crosshair className="w-4 h-4" /> },
            { label: "ZONES CLEANED",  value: cleaned,             color: "text-green-400", icon: <CheckCircle2 className="w-4 h-4" /> },
            { label: "ZONES OK",       value: alreadyOk,           color: "text-green-600", icon: <ShieldCheck className="w-4 h-4" /> },
            { label: "MISSION TIME",   value: formatTime(elapsedMs), color: "text-primary",  icon: <Clock className="w-4 h-4" /> },
          ].map(k => (
            <div key={k.label} className="bg-black/40 border border-border rounded p-3 text-center">
              <div className={`flex items-center justify-center gap-1.5 mb-1 ${k.color}`}>{k.icon}</div>
              <div className={`font-mono text-2xl font-bold ${k.color}`}>{k.value}</div>
              <div className="font-mono text-[9px] text-muted-foreground uppercase mt-1">{k.label}</div>
            </div>
          ))}
        </div>

        {/* Efficiency + Pressure */}
        <div className="grid grid-cols-2 gap-3">
          <div className="bg-black/40 border border-primary/30 rounded p-4 text-center">
            <div className="flex items-center justify-center gap-2 mb-2 text-primary">
              <Zap className="w-4 h-4" />
              <span className="font-mono text-xs uppercase">Cleaning Efficiency</span>
            </div>
            <div className="font-mono text-4xl font-bold text-primary mb-2">{efficiency.toFixed(1)}%</div>
            <Progress value={efficiency} className="h-2" />
          </div>
          <div className="bg-black/40 border border-cyan-500/20 rounded p-4 text-center">
            <div className="flex items-center justify-center gap-2 mb-2 text-cyan-400">
              <Droplets className="w-4 h-4" />
              <span className="font-mono text-xs uppercase">Hydrojet Pressure</span>
            </div>
            <div className="font-mono text-4xl font-bold text-cyan-400">{job?.pressureBar ?? 1200}</div>
            <div className="font-mono text-xs text-muted-foreground mt-1">BAR</div>
          </div>
        </div>

        {/* Zone table */}
        <div className="border border-border rounded overflow-hidden">
          <div className="bg-muted/30 px-4 py-2 border-b border-border">
            <span className="font-mono text-xs uppercase text-muted-foreground flex items-center gap-2">
              <FileBarChart2 className="w-4 h-4" /> Zone-by-Zone Inspection Report
            </span>
          </div>
          <div className="max-h-52 overflow-y-auto">
            <Table>
              <TableHeader className="bg-muted/20 sticky top-0">
                <TableRow className="border-border hover:bg-transparent">
                  {["ZONE", "FOULING", "STATUS", "RESULT"].map(h => (
                    <TableHead key={h} className="font-mono text-[10px] text-muted-foreground">{h}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {mission.zones.map(z => (
                  <TableRow key={z.id} className="border-border hover:bg-muted/10">
                    <TableCell className="font-mono text-sm font-bold">Z{z.zoneNumber}</TableCell>
                    <TableCell><FoulingDots level={z.foulingLevel} /></TableCell>
                    <TableCell>
                      {z.status === "CLEANED" && <Badge className="text-[9px] bg-green-500/20 text-green-400 border-green-500/30">CLEANED</Badge>}
                      {z.status === "CLEAN"   && <Badge className="text-[9px] bg-green-900/30 text-green-600 border-green-800/30">CLEAN</Badge>}
                      {z.status === "FOULED"  && <Badge className="text-[9px] bg-amber-500/20 text-amber-400 border-amber-500/30">FOULED</Badge>}
                    </TableCell>
                    <TableCell className="font-mono text-[10px] text-muted-foreground">
                      {z.status === "CLEANED" ? "✓ HYDROJET APPLIED" : z.status === "CLEAN" ? "✓ NO ACTION NEEDED" : "— PENDING"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>

        {/* Recommendation */}
        <div className="bg-green-900/10 border border-green-500/20 rounded p-4">
          <div className="font-mono text-xs text-green-400 uppercase tracking-wider mb-2">System Recommendation</div>
          <p className="text-sm text-muted-foreground font-mono leading-relaxed">
            {efficiency >= 95
              ? `Column ${job?.columnId ?? "UNIT_04"} restored to operational condition. ${cleaned} zones treated at ${job?.pressureBar ?? 1200} bar. Next inspection in 168 operating hours.`
              : `Cleaning cycle complete. ${cleaned} of ${mission.fouledZones} fouled zones treated. Schedule follow-up within 48 operating hours.`}
          </p>
        </div>

        <div className="flex gap-3 pt-2">
          <Button variant="outline" className="flex-1 font-mono text-xs" onClick={onClose}>CLOSE REPORT</Button>
          <Button className="flex-1 font-mono text-xs font-bold tracking-widest" onClick={onNewMission}>
            <Play className="w-4 h-4 mr-2" /> RUN NEW MISSION
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────
export default function MissionMonitor() {
  const queryClient = useQueryClient();
  const [activeJobId, setActiveJobId]       = useState<number | null>(null);
  const [selectedJobId, setSelectedJobId]   = useState<string>("");
  const [localElapsedMs, setLocalElapsedMs] = useState(0);
  const [viewMode, setViewMode]             = useState<"2d" | "3d">("2d");
  const [webGLOk, setWebGLOk]               = useState(false);
  const [reportOpen, setReportOpen]         = useState(false);
  const [reported, setReported]             = useState(false);
  const [demoLoading, setDemoLoading]       = useState(false);

  // Detect WebGL support once on mount
  useEffect(() => { setWebGLOk(detectWebGL()); }, []);

  const { data: jobs } = useGetRobotJobs({
    query: { queryKey: getGetRobotJobsQueryKey(), refetchInterval: 4000 },
  });

  const { data: missionState } = useGetMissionState(activeJobId!, {
    query: {
      queryKey: getGetMissionStateQueryKey(activeJobId!),
      refetchInterval: 1000,
      enabled: !!activeJobId,
    },
  });

  const startMission = useStartMission();

  // Auto-attach to any job that already has an active mission
  useEffect(() => {
    if (activeJobId || !jobs) return;
    const running = jobs.find(j => j.status === "ACTIVE");
    if (running) setActiveJobId(running.id);
  }, [jobs, activeJobId]);

  // Local timer
  useEffect(() => {
    if (!missionState) return;
    setLocalElapsedMs(missionState.elapsedMs);
    if (missionState.phase === "COMPLETE") return;
    const id = setInterval(() => setLocalElapsedMs(p => p + 100), 100);
    return () => clearInterval(id);
  }, [missionState?.elapsedMs, missionState?.phase]);

  // Auto-open completion report
  useEffect(() => {
    if (missionState?.phase === "COMPLETE" && !reported) {
      setReported(true);
      setTimeout(() => setReportOpen(true), 900);
    }
  }, [missionState?.phase, reported]);

  // ─── Launch from selector ──────────────────────────────────────────────────
  const handleLaunch = () => {
    if (!selectedJobId) return;
    const jobId = parseInt(selectedJobId, 10);
    startMission.mutate({ id: jobId }, {
      onSuccess: () => {
        setActiveJobId(jobId);
        setReported(false);
        queryClient.invalidateQueries({ queryKey: getGetRobotJobsQueryKey() });
      },
    });
  };

  // ─── Quick Demo (one click) ────────────────────────────────────────────────
  const handleQuickDemo = async () => {
    setDemoLoading(true);
    try {
      // 1. Predict
      const predRes = await fetch("/api/predict", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pressureDrop:   +(0.45 + Math.random() * 0.45).toFixed(2),
          temperature:    +(50 + Math.random() * 20).toFixed(1),
          flowRate:       +(55 + Math.random() * 30).toFixed(1),
          operatingHours: Math.round(100 + Math.random() * 200),
          productionRate: +(60 + Math.random() * 30).toFixed(1),
        }),
      });
      const pred = await predRes.json();

      // 2. Dispatch job
      const dispRes = await fetch("/api/robot/dispatch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          columnId:     "UNIT_04",
          predictionId: pred.id,
          pressureBar:  pred.hydroPressure,
          priority:     1,
        }),
      });
      const dispatched = await dispRes.json();

      // 3. Start mission immediately
      await fetch(`/api/robot/jobs/${dispatched.id}/mission/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });

      setActiveJobId(dispatched.id);
      setReported(false);
      queryClient.invalidateQueries({ queryKey: getGetRobotJobsQueryKey() });
    } catch (e) {
      console.error("Demo failed", e);
    } finally {
      setDemoLoading(false);
    }
  };

  const handleReset = () => {
    setActiveJobId(null);
    setSelectedJobId("");
    setLocalElapsedMs(0);
    setReported(false);
    setReportOpen(false);
  };

  const phase       = missionState?.phase ?? "PENDING";
  const progressPct = missionState?.progressPct ?? 0;
  const robotZone   = missionState?.robotZone ?? null;
  const isComplete  = phase === "COMPLETE";
  const zones       = missionState?.zones ?? [];
  const currentJob  = jobs?.find(j => j.id === activeJobId) ?? jobs?.find(j => j.id === parseInt(selectedJobId, 10));
  const queuedJobs  = jobs?.filter(j => j.status === "QUEUED" || j.status === "ACTIVE") ?? [];

  return (
    <div className="space-y-4 animate-in fade-in slide-in-from-bottom-4 duration-500">

      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight mb-1 flex items-center gap-3">
            <Radio className="w-7 h-7 text-primary" />
            Mission Monitor
          </h1>
          <p className="text-muted-foreground text-xs font-mono uppercase tracking-wider">
            Live column visualization &amp; hydrojet robot tracking
          </p>
        </div>
        <div className="flex items-center gap-3 flex-shrink-0">
          {/* View toggle — only when mission is active AND WebGL works */}
          {activeJobId && webGLOk && (
            <Tabs value={viewMode} onValueChange={v => setViewMode(v as "2d" | "3d")}>
              <TabsList className="bg-muted/50 border border-border font-mono text-xs h-9">
                <TabsTrigger value="3d" className="text-xs font-mono flex items-center gap-1.5 px-3">
                  <Box className="w-3.5 h-3.5" /> 3D
                </TabsTrigger>
                <TabsTrigger value="2d" className="text-xs font-mono flex items-center gap-1.5 px-3">
                  <LayoutTemplate className="w-3.5 h-3.5" /> 2D
                </TabsTrigger>
              </TabsList>
            </Tabs>
          )}
          {/* Quick demo */}
          {!activeJobId && (
            <Button
              size="sm"
              variant="outline"
              className="font-mono text-xs border-primary/50 text-primary hover:bg-primary/10 gap-2"
              disabled={demoLoading}
              onClick={handleQuickDemo}
            >
              {demoLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FlaskConical className="w-3.5 h-3.5" />}
              QUICK DEMO
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">

        {/* ── LEFT: Column Visualizer ── */}
        <Card className="lg:col-span-5 border-border bg-card shadow-lg flex flex-col overflow-hidden" style={{ minHeight: 580 }}>
          <CardHeader className="border-b border-border bg-muted/20 py-3 px-5">
            <CardTitle className="text-xs font-mono uppercase tracking-widest flex justify-between items-center">
              <span>Column Visualizer</span>
              {activeJobId && (
                <span className="text-muted-foreground font-normal text-[10px]">
                  {currentJob?.columnId ?? "UNIT_04"} &nbsp;|&nbsp; {currentJob?.pressureBar ?? "—"} BAR
                </span>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0 flex-1 bg-[#060a12]" style={{ minHeight: 520 }}>
            {activeJobId ? (
              viewMode === "3d" && webGLOk ? (
                <Scene3DBoundary onFallback={() => setViewMode("2d")}>
                  <Suspense fallback={
                    <div className="w-full h-full flex flex-col items-center justify-center gap-3">
                      <Loader2 className="w-8 h-8 animate-spin text-primary" />
                      <span className="font-mono text-xs text-muted-foreground">LOADING 3D ENGINE...</span>
                    </div>
                  }>
                    <ColumnScene3D zones={zones} phase={phase} robotZone={robotZone} pressureBar={currentJob?.pressureBar} elapsedMs={localElapsedMs} />
                  </Suspense>
                </Scene3DBoundary>
              ) : (
                <Column2D zones={zones} phase={phase} robotZone={robotZone} elapsedMs={localElapsedMs} />
              )
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center gap-5 p-8">
                <div className="w-28 h-56 border-2 border-dashed border-border/30 rounded flex flex-col">
                  {Array.from({ length: 10 }, (_, i) => (
                    <div key={i} className="flex-1 border-b border-border/20 last:border-b-0" />
                  ))}
                </div>
                <div className="text-center space-y-2">
                  <p className="font-mono text-xs text-muted-foreground uppercase tracking-wider">
                    No active mission
                  </p>
                  <p className="font-mono text-[10px] text-muted-foreground/60">
                    Click <span className="text-primary font-bold">QUICK DEMO</span> to launch instantly
                  </p>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* ── RIGHT: Controls ── */}
        <div className="lg:col-span-7 flex flex-col gap-4">

          {/* Mission status header */}
          <Card className="border-border bg-card/50 shadow-lg">
            <CardContent className="p-5">
              {activeJobId ? (
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                    <div>
                      <div className="font-mono text-xs text-muted-foreground uppercase tracking-widest mb-1">Active Mission</div>
                      <div className="font-mono font-bold text-2xl">M-{missionState?.missionId ?? "—"}</div>
                      <div className="font-mono text-xs text-muted-foreground mt-0.5">
                        JOB #{activeJobId} &nbsp;|&nbsp; {currentJob?.columnId ?? "UNIT_04"}
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-2">
                      {getPhaseBadge(phase)}
                      <div className="flex items-center gap-2 font-mono text-xl">
                        <Timer className="w-4 h-4 text-muted-foreground" />
                        {formatTime(localElapsedMs)}
                      </div>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between font-mono text-[10px] text-muted-foreground">
                      <span>MISSION PROGRESS</span>
                      <span>{Math.round(progressPct)}%</span>
                    </div>
                    <Progress value={progressPct} className="h-2" />
                  </div>
                  {isComplete && (
                    <Button
                      size="sm"
                      className="w-full font-mono text-xs font-bold border border-green-500/40 bg-green-500/10 text-green-400 hover:bg-green-500/20"
                      variant="ghost"
                      onClick={() => setReportOpen(true)}
                    >
                      <FileBarChart2 className="w-4 h-4 mr-2" />
                      VIEW COMPLETION REPORT
                    </Button>
                  )}
                </div>
              ) : (
                <div className="text-center py-2">
                  <div className="font-mono text-sm text-muted-foreground uppercase">No Active Mission</div>
                  <p className="text-xs text-muted-foreground mt-1">Use QUICK DEMO above or select a queued job below.</p>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Launch panel */}
          {!activeJobId && (
            <Card className="border-primary/40 bg-primary/5 shadow-[0_0_30px_rgba(245,158,11,0.06)]">
              <CardHeader className="pb-3">
                <CardTitle className="font-mono text-sm uppercase tracking-wider flex items-center gap-2">
                  <Play className="w-4 h-4 text-primary" /> Mission Control Setup
                </CardTitle>
                <CardDescription className="text-xs">
                  Select a queued job and launch — or use{" "}
                  <span className="text-primary font-bold">QUICK DEMO</span> to auto-create a test run instantly.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-1.5">
                  <label className="font-mono text-[10px] text-muted-foreground uppercase tracking-wider">Select Queued Job</label>
                  <Select value={selectedJobId} onValueChange={setSelectedJobId}>
                    <SelectTrigger className="font-mono text-sm bg-background border-border">
                      <SelectValue placeholder="-- SELECT JOB --" />
                    </SelectTrigger>
                    <SelectContent>
                      {queuedJobs.length === 0 && <SelectItem value="none" disabled>NO QUEUED JOBS — USE QUICK DEMO</SelectItem>}
                      {queuedJobs.map(j => (
                        <SelectItem key={j.id} value={j.id.toString()} className="font-mono text-xs">
                          JOB #{j.id} — {j.columnId} | {j.pressureBar} BAR ({j.status})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <Button
                  size="lg"
                  className="w-full font-bold font-mono tracking-widest h-12"
                  disabled={!selectedJobId || selectedJobId === "none" || startMission.isPending}
                  onClick={handleLaunch}
                >
                  {startMission.isPending
                    ? <><Loader2 className="w-5 h-5 mr-2 animate-spin" /> INITIALIZING...</>
                    : <><Target className="w-5 h-5 mr-2" /> LAUNCH AUTONOMOUS MISSION</>}
                </Button>
              </CardContent>
            </Card>
          )}

          {/* Live zone log */}
          {activeJobId && missionState && !isComplete && (
            <Card className="border-border bg-card/50 flex-1">
              <CardHeader className="border-b border-border bg-muted/20 py-3 px-5">
                <CardTitle className="text-xs font-mono uppercase tracking-widest flex items-center gap-2">
                  <Crosshair className="w-3.5 h-3.5 text-primary" /> Live Scan &amp; Clean Log
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <div className="max-h-72 overflow-y-auto">
                  <Table>
                    <TableHeader className="bg-muted/30 sticky top-0">
                      <TableRow className="border-border hover:bg-transparent">
                        {["ZONE", "STATUS", "FOULING", "LOG"].map(h => (
                          <TableHead key={h} className="font-mono text-[9px] text-muted-foreground">{h}</TableHead>
                        ))}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {zones.filter(z => z.status !== "PENDING").map(z => (
                        <TableRow key={z.id} className="border-border hover:bg-muted/10">
                          <TableCell className="font-mono text-xs font-bold">Z{z.zoneNumber}</TableCell>
                          <TableCell>
                            {z.status === "SCANNING" && <Badge className="text-[9px] bg-blue-500/20 text-blue-400 border-blue-500/30 animate-pulse">SCANNING</Badge>}
                            {z.status === "CLEAN"    && <Badge className="text-[9px] bg-green-500/20 text-green-500 border-green-500/30">CLEAN</Badge>}
                            {z.status === "FOULED"   && <Badge className="text-[9px] bg-amber-500/20 text-amber-400 border-amber-500/30">FOULED</Badge>}
                            {z.status === "CLEANING" && <Badge className="text-[9px] bg-cyan-500/20 text-cyan-300 border-cyan-500/30 animate-pulse">JETTING</Badge>}
                            {z.status === "CLEANED"  && <Badge className="text-[9px] bg-green-500/20 text-green-400 border-green-500/30">CLEANED</Badge>}
                          </TableCell>
                          <TableCell><FoulingDots level={z.foulingLevel} /></TableCell>
                          <TableCell className="font-mono text-[9px] text-muted-foreground">
                            {z.status === "CLEANED"  ? "HYDROJET OK" :
                             z.status === "CLEANING" ? "JETTING..." :
                             z.status === "FOULED"   ? "QUEUED" :
                             z.status === "CLEAN"    ? "PASS" :
                             z.status === "SCANNING" ? "IN PROGRESS" : "—"}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Post-mission quick stats bar */}
          {isComplete && missionState && (
            <Card className="border-green-500/30 bg-green-500/5">
              <CardContent className="p-4 flex items-center justify-between gap-4">
                <div className="grid grid-cols-3 gap-6 flex-1 text-center">
                  {[
                    { l: "FOULED",     v: missionState.fouledZones,  c: "text-amber-400" },
                    { l: "CLEANED",    v: missionState.cleanedZones, c: "text-green-400" },
                    { l: "EFFICIENCY", v: `${(currentJob?.cleaningEfficiency ?? 95).toFixed(1)}%`, c: "text-primary" },
                  ].map(s => (
                    <div key={s.l}>
                      <div className={`font-mono text-xl font-bold ${s.c}`}>{s.v}</div>
                      <div className="font-mono text-[9px] text-muted-foreground uppercase">{s.l}</div>
                    </div>
                  ))}
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="font-mono text-xs border-border whitespace-nowrap"
                  onClick={handleReset}
                >
                  NEW MISSION
                </Button>
              </CardContent>
            </Card>
          )}

        </div>
      </div>

      {/* Completion Report Modal */}
      {missionState && isComplete && (
        <CompletionReport
          open={reportOpen}
          onClose={() => setReportOpen(false)}
          onNewMission={handleReset}
          mission={missionState}
          job={currentJob}
          elapsedMs={localElapsedMs}
        />
      )}
    </div>
  );
}

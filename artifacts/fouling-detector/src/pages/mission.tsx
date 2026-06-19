import { useState, useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useGetRobotJobs,
  useGetMissionState,
  useStartMission,
  getGetMissionStateQueryKey,
  getGetRobotJobsQueryKey
} from "@workspace/api-client-react";

import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Progress } from "@/components/ui/progress";
import { Radio, Play, CheckCircle2, Crosshair, Droplets, Target, Timer, Loader2 } from "lucide-react";

const formatTime = (ms: number) => {
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
};

export default function MissionMonitor() {
  const queryClient = useQueryClient();
  const [activeJobId, setActiveJobId] = useState<number | null>(null);
  const [selectedJobId, setSelectedJobId] = useState<string>("");
  const [localElapsedMs, setLocalElapsedMs] = useState(0);

  const { data: jobs } = useGetRobotJobs({
    query: { queryKey: getGetRobotJobsQueryKey(), refetchInterval: 5000 }
  });

  const { data: missionState } = useGetMissionState(activeJobId!, {
    query: {
      queryKey: getGetMissionStateQueryKey(activeJobId!),
      refetchInterval: 1200,
      enabled: !!activeJobId && missionState?.phase !== "COMPLETE"
    }
  });

  const startMission = useStartMission();

  const handleLaunch = () => {
    if (!selectedJobId) return;
    const jobId = parseInt(selectedJobId, 10);
    startMission.mutate({ id: jobId }, {
      onSuccess: () => {
        setActiveJobId(jobId);
        queryClient.invalidateQueries({ queryKey: getGetRobotJobsQueryKey() });
      }
    });
  };

  const handleReset = () => {
    setActiveJobId(null);
    setSelectedJobId("");
    setLocalElapsedMs(0);
  };

  // Sync elapsed time
  useEffect(() => {
    if (missionState) {
      setLocalElapsedMs(missionState.elapsedMs);
      if (missionState.phase !== "COMPLETE") {
        const interval = setInterval(() => {
          setLocalElapsedMs(prev => prev + 100);
        }, 100);
        return () => clearInterval(interval);
      }
    }
  }, [missionState?.elapsedMs, missionState?.phase]);

  // Derived variables for display
  const phase = missionState?.phase || "PENDING";
  const progressPct = missionState?.progressPct || 0;
  const robotZone = missionState?.robotZone;
  const isComplete = phase === "COMPLETE";

  const getRobotPosition = () => {
    if (phase === "ENTERING") return "-5%";
    if (phase === "EXITING" || isComplete) return "-5%";
    if (robotZone !== null && robotZone !== undefined) {
      // 10 zones. Zone 1 is at top (0-10%), Zone 10 is at bottom (90-100%)
      // Place robot in center of the zone
      return `${(robotZone - 1) * 10 + 5}%`;
    }
    return "-5%";
  };

  const activeOrQueuedJobs = jobs?.filter(j => j.status === "QUEUED" || j.status === "ACTIVE") || [];
  const currentJob = jobs?.find(j => j.id === activeJobId) || jobs?.find(j => j.id === parseInt(selectedJobId, 10));

  const getPhaseBadge = () => {
    switch (phase) {
      case "ENTERING": return <Badge className="bg-muted text-muted-foreground font-mono">ENTERING</Badge>;
      case "SCANNING": return <Badge className="bg-blue-500 text-white font-mono animate-pulse">SCANNING</Badge>;
      case "CLEANING": return <Badge className="bg-cyan-500 text-white font-mono animate-pulse">CLEANING</Badge>;
      case "EXITING": return <Badge className="bg-amber-500 text-white font-mono">EXITING</Badge>;
      case "COMPLETE": return <Badge className="bg-green-600 text-white font-mono">COMPLETE</Badge>;
      default: return <Badge variant="outline" className="font-mono">PENDING</Badge>;
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div>
        <h1 className="text-3xl font-bold tracking-tight mb-2 flex items-center gap-3">
          <Radio className="w-8 h-8 text-primary" />
          Mission Monitor
        </h1>
        <p className="text-muted-foreground text-sm font-mono uppercase tracking-wider">
          Live column visualization & hydrojet tracking
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        
        {/* LEFT PANEL: Column Visualizer */}
        <Card className="lg:col-span-5 border-border bg-card shadow-lg flex flex-col min-h-[600px]">
          <CardHeader className="border-b border-border bg-muted/20 pb-4">
            <CardTitle className="text-lg font-mono uppercase tracking-wider flex justify-between items-center">
              <span>Column Visualizer</span>
              {missionState && <span className="text-xs text-muted-foreground">LATEX_COLUMN // {currentJob?.columnId}</span>}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-8 flex-1 flex flex-col items-center justify-center bg-[#111827]">
            
            <div className="relative w-48 h-[500px] border-4 border-gray-600 rounded-sm bg-gray-900 flex flex-col overflow-hidden">
              
              {/* 10 Zones */}
              {Array.from({ length: 10 }).map((_, i) => {
                const zoneNum = i + 1;
                const zoneData = missionState?.zones.find(z => z.zoneNumber === zoneNum);
                const status = zoneData?.status || "PENDING";
                const level = zoneData?.foulingLevel || 0;

                let bgClass = "bg-gray-800";
                let borderClass = "border-gray-700";
                
                if (status === "SCANNING") bgClass = "bg-blue-900/40 animate-pulse";
                else if (status === "CLEAN") bgClass = "bg-green-900/40";
                else if (status === "FOULED") {
                  if (level === 1) bgClass = "bg-amber-900/40 bg-fouled-light";
                  else if (level === 2) bgClass = "bg-amber-800/50 bg-fouled-medium";
                  else if (level === 3) bgClass = "bg-amber-600/60 bg-fouled-heavy";
                }
                else if (status === "CLEANING") bgClass = "bg-cyan-900/60 bg-hydrojet";
                else if (status === "CLEANED") bgClass = "bg-green-600/30";

                return (
                  <div key={zoneNum} className={`flex-1 w-full border-b last:border-b-0 ${borderClass} ${bgClass} relative flex items-center justify-center transition-colors duration-500`}>
                    <span className="font-mono text-xs text-white/50 absolute left-2 font-bold opacity-50 z-10 drop-shadow-md">
                      Z{zoneNum}
                    </span>
                  </div>
                );
              })}

              {/* Robot Indicator */}
              {activeJobId && !isComplete && (
                <div 
                  className="absolute w-20 h-8 bg-zinc-200 rounded border-2 border-zinc-400 shadow-[0_0_15px_rgba(255,255,255,0.2)] flex items-center justify-center left-1/2 -translate-x-1/2 -translate-y-1/2 transition-all duration-[800ms] ease-in-out z-20"
                  style={{ top: getRobotPosition() }}
                >
                  <div className={`w-2 h-2 rounded-full absolute -left-1 -ml-2 ${
                    phase === "SCANNING" ? "bg-blue-500 animate-pulse shadow-[0_0_10px_#3b82f6]" :
                    phase === "CLEANING" ? "bg-cyan-400 animate-pulse shadow-[0_0_10px_#22d3ee]" :
                    "bg-amber-500"
                  }`} />
                  <span className="font-mono text-[10px] font-bold text-zinc-900">ROBOT</span>
                  <div className={`w-2 h-2 rounded-full absolute -right-1 -mr-2 ${
                    phase === "SCANNING" ? "bg-blue-500 animate-pulse shadow-[0_0_10px_#3b82f6]" :
                    phase === "CLEANING" ? "bg-cyan-400 animate-pulse shadow-[0_0_10px_#22d3ee]" :
                    "bg-amber-500"
                  }`} />
                  
                  {/* Hovering label for Cleaning */}
                  {phase === "CLEANING" && (
                    <div className="absolute -right-20 top-1/2 -translate-y-1/2 font-mono text-[10px] text-cyan-400 font-bold bg-cyan-950/80 px-2 py-0.5 rounded border border-cyan-500/50 animate-pulse">
                      JETTING
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Phase Banner */}
            {activeJobId && (
              <div className="mt-8 bg-black/50 border border-border rounded px-6 py-3 text-center min-w-[280px]">
                <div className="font-mono text-xs text-muted-foreground mb-1 uppercase tracking-widest">MISSION PHASE</div>
                <div className="font-mono font-bold text-lg text-primary">
                  {phase === "ENTERING" && "ENTERING COLUMN"}
                  {phase === "SCANNING" && `SCANNING ZONE ${robotZone}/10`}
                  {phase === "CLEANING" && `CLEANING ZONE ${robotZone}`}
                  {phase === "EXITING" && "EXITING COLUMN"}
                  {phase === "COMPLETE" && "MISSION COMPLETE"}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* RIGHT PANEL: Controls & Status */}
        <div className="lg:col-span-7 flex flex-col gap-6">
          
          {/* Mission Header */}
          <Card className="border-border bg-card/50 shadow-lg">
            <CardContent className="p-6">
              {activeJobId ? (
                <div className="space-y-6">
                  <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                    <div>
                      <div className="font-mono text-sm text-muted-foreground uppercase tracking-widest mb-1">Active Mission</div>
                      <div className="font-mono font-bold text-2xl">ID: M-{missionState?.missionId || '---'}</div>
                      <div className="font-mono text-xs text-muted-foreground mt-1">JOB_REF: #{activeJobId} | TARGET: {currentJob?.columnId || "UNIT_04"}</div>
                    </div>
                    <div className="flex flex-col items-end gap-2">
                      {getPhaseBadge()}
                      <div className="flex items-center gap-2 text-xl font-mono mt-1">
                        <Timer className="w-5 h-5 text-muted-foreground" />
                        {formatTime(localElapsedMs)}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex justify-between text-xs font-mono text-muted-foreground">
                      <span>MISSION PROGRESS</span>
                      <span>{Math.round(progressPct)}%</span>
                    </div>
                    <Progress value={progressPct} className="h-2" />
                  </div>
                </div>
              ) : (
                <div className="p-4 text-center">
                  <h2 className="text-xl font-bold font-mono text-muted-foreground uppercase tracking-wider mb-2">No Active Mission</h2>
                  <p className="text-sm text-muted-foreground max-w-md mx-auto">Select a queued or active job below to launch the autonomous mission visualizer.</p>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Launch Panel (when no mission) */}
          {!activeJobId && (
            <Card className="border-primary/50 bg-primary/5 shadow-[0_0_30px_rgba(245,158,11,0.1)] flex-1">
              <CardHeader>
                <CardTitle className="font-mono flex items-center gap-2 uppercase tracking-wider">
                  <Play className="w-5 h-5 text-primary" />
                  Mission Control Setup
                </CardTitle>
                <CardDescription>
                  The robot will autonomously enter the column, scan all 10 zones for latex fouling, perform precision hydrojet cleaning on fouled zones, then exit.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="space-y-2">
                  <label className="text-xs font-mono text-muted-foreground uppercase">Select Target Job</label>
                  <Select value={selectedJobId} onValueChange={setSelectedJobId}>
                    <SelectTrigger className="font-mono text-sm bg-background border-border">
                      <SelectValue placeholder="-- SELECT JOB --" />
                    </SelectTrigger>
                    <SelectContent>
                      {activeOrQueuedJobs.length === 0 && (
                        <SelectItem value="none" disabled>NO QUEUED JOBS</SelectItem>
                      )}
                      {activeOrQueuedJobs.map(job => (
                        <SelectItem key={job.id} value={job.id.toString()} className="font-mono text-sm">
                          JOB #{job.id} - {job.columnId} ({job.status})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                
                <Button 
                  size="lg" 
                  className="w-full font-bold font-mono tracking-widest text-lg h-14"
                  disabled={!selectedJobId || startMission.isPending}
                  onClick={handleLaunch}
                >
                  {startMission.isPending ? (
                    <><Loader2 className="w-6 h-6 mr-3 animate-spin" /> INITIALIZING...</>
                  ) : (
                    <><Target className="w-6 h-6 mr-3" /> LAUNCH AUTONOMOUS MISSION</>
                  )}
                </Button>
              </CardContent>
            </Card>
          )}

          {/* Zone Status Table */}
          {activeJobId && missionState && !isComplete && (
            <Card className="border-border bg-card/50 shadow-lg flex-1">
              <CardHeader className="border-b border-border bg-muted/20 pb-4">
                <CardTitle className="text-sm font-mono uppercase tracking-wider flex items-center gap-2">
                  <Crosshair className="w-4 h-4 text-primary" />
                  Live Scan & Clean Log
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0 overflow-hidden">
                <div className="max-h-[350px] overflow-y-auto">
                  <Table>
                    <TableHeader className="bg-muted/50 sticky top-0 z-10">
                      <TableRow className="hover:bg-transparent border-border">
                        <TableHead className="font-mono text-xs text-muted-foreground">ZONE</TableHead>
                        <TableHead className="font-mono text-xs text-muted-foreground">STATUS</TableHead>
                        <TableHead className="font-mono text-xs text-muted-foreground">FOULING LVL</TableHead>
                        <TableHead className="font-mono text-xs text-muted-foreground text-right">LOG</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {missionState.zones.map((zone) => {
                        // Only show zones that have been scanned or are currently being scanned
                        if (zone.status === "PENDING" && phase !== "SCANNING") return null;
                        
                        return (
                          <TableRow key={zone.id} className="border-border border-b hover:bg-muted/20 transition-colors">
                            <TableCell className="font-mono text-sm font-bold">Z{zone.zoneNumber}</TableCell>
                            <TableCell>
                              {zone.status === "PENDING" && <Badge variant="outline" className="text-xs">PENDING</Badge>}
                              {zone.status === "SCANNING" && <Badge className="bg-blue-500/20 text-blue-500 border-blue-500/50 text-xs animate-pulse">SCANNING</Badge>}
                              {zone.status === "CLEAN" && <Badge className="bg-green-500/20 text-green-500 border-green-500/50 text-xs">CLEAN</Badge>}
                              {zone.status === "FOULED" && <Badge className="bg-amber-500/20 text-amber-500 border-amber-500/50 text-xs">FOULED</Badge>}
                              {zone.status === "CLEANING" && <Badge className="bg-cyan-500/20 text-cyan-400 border-cyan-500/50 text-xs animate-pulse">CLEANING</Badge>}
                              {zone.status === "CLEANED" && <Badge className="bg-green-500/20 text-green-500 border-green-500/50 text-xs">CLEANED</Badge>}
                            </TableCell>
                            <TableCell className="font-mono text-sm text-amber-500">
                              {zone.foulingLevel > 0 ? (
                                <div className="flex items-center gap-1">
                                  <span>{zone.foulingLevel}</span>
                                  <span className="flex">
                                    {Array.from({ length: 3 }).map((_, i) => (
                                      <span key={i} className={i < zone.foulingLevel ? "text-amber-500" : "text-muted-foreground opacity-30"}>●</span>
                                    ))}
                                  </span>
                                </div>
                              ) : zone.status !== "PENDING" && zone.status !== "SCANNING" ? (
                                <span className="text-green-500">0</span>
                              ) : (
                                <span className="text-muted-foreground opacity-50">-</span>
                              )}
                            </TableCell>
                            <TableCell className="font-mono text-[10px] text-right text-muted-foreground">
                              {zone.cleanedAt ? `CLEANED ${zone.cleanedAt.split('T')[1].substring(0, 8)}` :
                               zone.cleanStartedAt ? `JETTING...` :
                               zone.scannedAt ? `SCANNED ${zone.scannedAt.split('T')[1].substring(0, 8)}` :
                               "-"}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Completion Summary */}
          {activeJobId && isComplete && (
            <Card className="border-green-500/50 bg-green-500/5 shadow-[0_0_30px_rgba(34,197,94,0.1)] flex-1">
              <CardHeader className="pb-4">
                <CardTitle className="font-mono flex items-center gap-2 uppercase tracking-wider text-green-500">
                  <CheckCircle2 className="w-6 h-6" />
                  Mission Debrief
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="grid grid-cols-2 gap-4">
                  <div className="bg-background border border-border p-4 rounded text-center">
                    <div className="font-mono text-xs text-muted-foreground uppercase mb-1">Fouled Zones Found</div>
                    <div className="font-mono text-3xl font-bold text-amber-500">{missionState.fouledZones}</div>
                  </div>
                  <div className="bg-background border border-border p-4 rounded text-center">
                    <div className="font-mono text-xs text-muted-foreground uppercase mb-1">Zones Cleaned</div>
                    <div className="font-mono text-3xl font-bold text-green-500">{missionState.cleanedZones}</div>
                  </div>
                  <div className="bg-background border border-border p-4 rounded text-center col-span-2">
                    <div className="font-mono text-xs text-muted-foreground uppercase mb-1">Cleaning Efficiency</div>
                    <div className="font-mono text-3xl font-bold text-primary">{currentJob?.cleaningEfficiency || 100}%</div>
                  </div>
                </div>

                <div className="pt-4 border-t border-border">
                  <Button 
                    size="lg" 
                    variant="outline"
                    className="w-full font-bold font-mono tracking-widest border-green-500/50 hover:bg-green-500/10 text-green-500 hover:text-green-400"
                    onClick={handleReset}
                  >
                    RUN NEW MISSION
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

        </div>
      </div>
    </div>
  );
}
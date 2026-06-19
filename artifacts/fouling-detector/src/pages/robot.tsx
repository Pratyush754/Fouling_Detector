import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import {
  useGetRobotStatus,
  useGetRobotJobs,
  useDispatchRobotJob,
  useAdvanceRobotJob,
  useAbortRobotJob,
  useSetAutoMode,
  getGetRobotStatusQueryKey,
  getGetRobotJobsQueryKey
} from "@workspace/api-client-react";

import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";

import {
  Bot, Power, Zap, Clock, FastForward, Loader2, Gauge, Target, FileText, CheckCircle2, AlertTriangle, ShieldAlert, XCircle
} from "lucide-react";

const dispatchSchema = z.object({
  pressureBar: z.coerce.number().min(800).max(1500),
  columnId: z.string().min(1),
  notes: z.string().optional(),
});

export default function RobotControl() {
  const queryClient = useQueryClient();

  const { data: status, isLoading: isStatusLoading } = useGetRobotStatus({
    query: { queryKey: getGetRobotStatusQueryKey(), refetchInterval: 5000 }
  });
  const { data: jobs, isLoading: isJobsLoading } = useGetRobotJobs({
    query: { queryKey: getGetRobotJobsQueryKey(), refetchInterval: 5000 }
  });

  const dispatchJob = useDispatchRobotJob();
  const advanceJob = useAdvanceRobotJob();
  const abortJob = useAbortRobotJob();
  const setAutoMode = useSetAutoMode();

  const form = useForm<z.infer<typeof dispatchSchema>>({
    resolver: zodResolver(dispatchSchema),
    defaultValues: {
      pressureBar: 1200,
      columnId: "UNIT_04",
      notes: "",
    },
  });

  const handleDispatch = (values: z.infer<typeof dispatchSchema>) => {
    dispatchJob.mutate({ data: values }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetRobotJobsQueryKey() });
        queryClient.invalidateQueries({ queryKey: getGetRobotStatusQueryKey() });
        form.reset();
      }
    });
  };

  const handleAdvance = (id: number) => {
    advanceJob.mutate({ id }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetRobotJobsQueryKey() });
        queryClient.invalidateQueries({ queryKey: getGetRobotStatusQueryKey() });
      }
    });
  };

  const handleAbort = (id: number) => {
    if (confirm("ABORT: Are you sure you want to terminate this job immediately?")) {
      abortJob.mutate({ id }, {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getGetRobotJobsQueryKey() });
          queryClient.invalidateQueries({ queryKey: getGetRobotStatusQueryKey() });
        }
      });
    }
  };

  const handleAutoModeToggle = (checked: boolean) => {
    setAutoMode.mutate({ data: { autoMode: checked, autoTriggerLevel: status?.autoTriggerLevel ?? 2 } }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetRobotStatusQueryKey() });
      }
    });
  };

  const handleAutoTriggerChange = (val: string) => {
    const level = parseInt(val, 10);
    setAutoMode.mutate({ data: { autoMode: status?.autoMode ?? false, autoTriggerLevel: level } }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetRobotStatusQueryKey() });
      }
    });
  };

  const activeJobs = jobs?.filter(j => j.status === "QUEUED" || j.status === "ACTIVE") || [];
  const historyJobs = jobs?.filter(j => j.status === "COMPLETED" || j.status === "ABORTED") || [];

  const getRobotStateBadge = (state?: string) => {
    switch (state) {
      case "IDLE": return <Badge className="bg-green-500/20 text-green-500 border-green-500/50 font-mono tracking-widest"><Power className="w-3 h-3 mr-2" /> IDLE</Badge>;
      case "ACTIVE": return <Badge className="bg-amber-500/20 text-amber-500 border-amber-500/50 font-mono tracking-widest animate-pulse"><Zap className="w-3 h-3 mr-2" /> ACTIVE</Badge>;
      case "QUEUED": return <Badge className="bg-blue-500/20 text-blue-500 border-blue-500/50 font-mono tracking-widest"><Clock className="w-3 h-3 mr-2" /> QUEUED</Badge>;
      default: return <Badge variant="outline" className="font-mono tracking-widest">{state || "UNKNOWN"}</Badge>;
    }
  };

  const getJobStatusBadge = (jobStatus: string) => {
    switch (jobStatus) {
      case "QUEUED": return <Badge className="bg-blue-500/20 text-blue-500 border-blue-500/50 font-mono">QUEUED</Badge>;
      case "ACTIVE": return <Badge className="bg-amber-500/20 text-amber-500 border-amber-500/50 font-mono animate-pulse">ACTIVE</Badge>;
      case "COMPLETED": return <Badge className="bg-green-500/20 text-green-500 border-green-500/50 font-mono">COMPLETED</Badge>;
      case "ABORTED": return <Badge className="bg-red-500/20 text-red-500 border-red-500/50 font-mono">ABORTED</Badge>;
      default: return <Badge variant="outline">{jobStatus}</Badge>;
    }
  };

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div>
        <h1 className="text-3xl font-bold tracking-tight mb-2 flex items-center gap-3">
          <Bot className="w-8 h-8 text-primary" />
          Robot Control Center
        </h1>
        <p className="text-muted-foreground text-sm font-mono uppercase tracking-wider">
          Automated Hydrojet Cleaning System / Terminal
        </p>
      </div>

      {/* Robot Status Bar */}
      <Card className="border-border bg-card/50 shadow-lg">
        <CardContent className="p-6">
          {isStatusLoading ? (
            <Skeleton className="h-12 w-full bg-muted/50" />
          ) : (
            <div className="flex flex-col md:flex-row items-center justify-between gap-6">
              <div className="flex items-center gap-6 w-full md:w-auto">
                <div className="space-y-1">
                  <div className="text-xs font-mono text-muted-foreground uppercase">System State</div>
                  <div>{getRobotStateBadge(status?.state)}</div>
                </div>
                <div className="space-y-1 border-l border-border pl-6">
                  <div className="text-xs font-mono text-muted-foreground uppercase">Active Job ID</div>
                  <div className="font-mono font-bold text-lg">{status?.activeJobId || "NONE"}</div>
                </div>
                <div className="space-y-1 border-l border-border pl-6">
                  <div className="text-xs font-mono text-muted-foreground uppercase">Queue</div>
                  <div className="font-mono font-bold text-lg">{status?.queuedCount || 0}</div>
                </div>
              </div>

              <div className="flex items-center gap-6 w-full md:w-auto p-4 bg-background/50 rounded-lg border border-border">
                <div className="flex items-center space-x-3">
                  <Switch 
                    id="auto-mode" 
                    checked={status?.autoMode}
                    onCheckedChange={handleAutoModeToggle}
                    disabled={setAutoMode.isPending}
                  />
                  <label
                    htmlFor="auto-mode"
                    className="text-sm font-mono font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70 flex items-center gap-2"
                  >
                    {status?.autoMode ? (
                      <><span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" /> AUTO DISPATCH: ON</>
                    ) : (
                      <><span className="w-2 h-2 rounded-full bg-muted-foreground" /> AUTO DISPATCH: OFF</>
                    )}
                  </label>
                </div>
                <div className="border-l border-border pl-6">
                  <Select 
                    value={status?.autoTriggerLevel?.toString()} 
                    onValueChange={handleAutoTriggerChange}
                    disabled={!status?.autoMode || setAutoMode.isPending}
                  >
                    <SelectTrigger className="w-[180px] font-mono text-xs h-8">
                      <SelectValue placeholder="Trigger Level" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="2" className="font-mono text-xs">MEDIUM + HEAVY FOULING</SelectItem>
                      <SelectItem value="3" className="font-mono text-xs">HEAVY FOULING ONLY</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-8 items-start">
        {/* Manual Dispatch Panel */}
        <div className="xl:col-span-4">
          <Card className="border-border bg-card/50 shadow-lg h-full">
            <CardHeader className="border-b border-border bg-muted/30 pb-4">
              <CardTitle className="text-lg flex items-center gap-2 font-mono uppercase tracking-wider">
                <Target className="w-5 h-5 text-primary" />
                Manual Dispatch
              </CardTitle>
              <CardDescription className="text-xs">
                Force a hydrojet cleaning run regardless of auto-mode setting.
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-6">
              <Form {...form}>
                <form onSubmit={form.handleSubmit(handleDispatch)} className="space-y-4">
                  <FormField
                    control={form.control}
                    name="columnId"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="font-mono text-xs text-muted-foreground uppercase flex items-center gap-2">
                          Target Column
                        </FormLabel>
                        <FormControl>
                          <Input className="font-mono bg-background" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="pressureBar"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="font-mono text-xs text-muted-foreground uppercase flex items-center gap-2">
                          <Gauge className="w-3.5 h-3.5" /> Pressure (BAR)
                        </FormLabel>
                        <FormControl>
                          <Input type="number" min="800" max="1500" className="font-mono bg-background" {...field} />
                        </FormControl>
                        <FormDescription className="text-[10px]">Range: 800 - 1500 BAR</FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="notes"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="font-mono text-xs text-muted-foreground uppercase flex items-center gap-2">
                          <FileText className="w-3.5 h-3.5" /> Operation Notes (Optional)
                        </FormLabel>
                        <FormControl>
                          <Textarea className="font-mono bg-background resize-none h-20 text-xs" placeholder="e.g. routine flush" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <div className="pt-4">
                    <Button 
                      type="submit" 
                      className="w-full font-bold tracking-widest font-mono uppercase" 
                      size="lg" 
                      disabled={dispatchJob.isPending}
                    >
                      {dispatchJob.isPending ? (
                        <><Loader2 className="w-5 h-5 mr-2 animate-spin" /> INITIATING SEQUENCE...</>
                      ) : (
                        <><Zap className="w-5 h-5 mr-2" /> DISPATCH HYDROJET</>
                      )}
                    </Button>
                  </div>
                </form>
              </Form>
            </CardContent>
          </Card>
        </div>

        {/* Active & Queued Jobs */}
        <div className="xl:col-span-8">
          <Card className="border-border bg-card/50 shadow-lg h-full">
            <CardHeader className="border-b border-border bg-muted/30 pb-4">
              <CardTitle className="text-lg flex items-center gap-2 font-mono uppercase tracking-wider">
                <Clock className="w-5 h-5 text-blue-500" />
                Active & Queued Operations
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {isJobsLoading ? (
                 <div className="p-6 space-y-4">
                   {[1, 2].map(i => <Skeleton key={i} className="h-24 w-full bg-muted/50" />)}
                 </div>
              ) : activeJobs.length === 0 ? (
                <div className="p-12 text-center text-muted-foreground flex flex-col items-center">
                  <CheckCircle2 className="w-12 h-12 mb-4 opacity-20 text-green-500" />
                  <p className="font-mono text-sm tracking-widest">NO ACTIVE OPERATIONS</p>
                  <p className="text-xs opacity-60 mt-1">Robot standing by</p>
                </div>
              ) : (
                <div className="divide-y divide-border">
                  {activeJobs.map((job) => (
                    <div key={job.id} className="p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 hover:bg-muted/10 transition-colors">
                      <div className="flex items-center gap-6">
                        <div className="space-y-1">
                          <div className="text-[10px] font-mono text-muted-foreground uppercase">Job ID</div>
                          <div className="font-mono font-bold">#{job.id}</div>
                        </div>
                        <div className="space-y-1">
                          <div className="text-[10px] font-mono text-muted-foreground uppercase">Status</div>
                          <div>{getJobStatusBadge(job.status)}</div>
                        </div>
                        <div className="space-y-1">
                          <div className="text-[10px] font-mono text-muted-foreground uppercase">Target / Pressure</div>
                          <div className="font-mono text-sm">{job.columnId} / {job.pressureBar}b</div>
                        </div>
                        <div className="space-y-1 hidden sm:block">
                          <div className="text-[10px] font-mono text-muted-foreground uppercase">Trigger</div>
                          <div className="font-mono text-sm">{job.triggeredBy}</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 w-full md:w-auto">
                        {job.status === "QUEUED" && (
                          <Button 
                            variant="secondary" 
                            size="sm" 
                            className="font-mono text-xs w-full md:w-auto"
                            onClick={() => handleAdvance(job.id)}
                            disabled={advanceJob.isPending}
                          >
                            <FastForward className="w-3.5 h-3.5 mr-1.5" /> START
                          </Button>
                        )}
                        {job.status === "ACTIVE" && (
                          <Button 
                            variant="outline" 
                            size="sm" 
                            className="font-mono text-xs text-green-500 hover:text-green-400 hover:bg-green-500/10 border-green-500/30 w-full md:w-auto"
                            onClick={() => handleAdvance(job.id)}
                            disabled={advanceJob.isPending}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" /> COMPLETE
                          </Button>
                        )}
                        <Button 
                          variant="ghost" 
                          size="sm" 
                          className="font-mono text-xs text-red-500 hover:text-red-400 hover:bg-red-500/10 w-full md:w-auto"
                          onClick={() => handleAbort(job.id)}
                          disabled={abortJob.isPending}
                        >
                          <XCircle className="w-3.5 h-3.5 mr-1.5" /> ABORT
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Job History */}
      <Card className="border-border bg-card/50 shadow-lg">
        <CardHeader className="border-b border-border bg-muted/30 pb-4">
          <CardTitle className="text-lg flex items-center gap-2 font-mono uppercase tracking-wider">
            <FileText className="w-5 h-5 text-muted-foreground" />
            Job History Logs
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {isJobsLoading ? (
            <div className="p-6 space-y-4">
               {[1, 2, 3].map(i => <Skeleton key={i} className="h-10 w-full bg-muted/50" />)}
             </div>
          ) : historyJobs.length === 0 ? (
            <div className="p-12 text-center text-muted-foreground flex flex-col items-center">
              <FileText className="w-12 h-12 mb-4 opacity-20" />
              <p className="font-mono text-sm tracking-widest">NO HISTORY LOGS FOUND</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader className="bg-muted/50">
                  <TableRow className="hover:bg-transparent border-border">
                    <TableHead className="font-mono text-xs text-muted-foreground">ID</TableHead>
                    <TableHead className="font-mono text-xs text-muted-foreground">STATUS</TableHead>
                    <TableHead className="font-mono text-xs text-muted-foreground">COLUMN / PRESSURE</TableHead>
                    <TableHead className="font-mono text-xs text-muted-foreground">TRIGGER</TableHead>
                    <TableHead className="font-mono text-xs text-muted-foreground">EFFICIENCY</TableHead>
                    <TableHead className="font-mono text-xs text-muted-foreground">COMPLETED AT</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {historyJobs.map((job) => (
                    <TableRow key={job.id} className="border-border border-b hover:bg-muted/30 transition-colors">
                      <TableCell className="font-mono text-sm font-bold">#{job.id}</TableCell>
                      <TableCell>{getJobStatusBadge(job.status)}</TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground">
                        {job.columnId} <br/> {job.pressureBar} BAR
                      </TableCell>
                      <TableCell className="font-mono text-xs">{job.triggeredBy}</TableCell>
                      <TableCell className="font-mono">
                        {job.cleaningEfficiency !== undefined && job.cleaningEfficiency !== null ? (
                          <div className="space-y-1 w-24">
                            <div className="text-[10px] text-right">{job.cleaningEfficiency}%</div>
                            <Progress value={job.cleaningEfficiency} className="h-1.5 bg-muted" />
                          </div>
                        ) : (
                          <span className="text-muted-foreground text-xs">N/A</span>
                        )}
                      </TableCell>
                      <TableCell className="font-mono text-sm">
                        {job.completedAt ? format(new Date(job.completedAt), "yyyy-MM-dd HH:mm") : "-"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
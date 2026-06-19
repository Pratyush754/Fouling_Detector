import { useGetFoulingStats, getGetFoulingStatsQueryKey } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { BarChart3, Activity, Target, AlertTriangle, ShieldAlert, CheckCircle2 } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";

export default function Stats() {
  const { data: stats, isLoading } = useGetFoulingStats({
    query: { queryKey: getGetFoulingStatsQueryKey() }
  });

  if (isLoading) {
    return (
      <div className="space-y-6">
         <div>
           <Skeleton className="h-10 w-48 mb-2" />
           <Skeleton className="h-4 w-96" />
         </div>
         <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
           {[1, 2, 3, 4].map(i => (
             <Skeleton key={i} className="h-32 w-full rounded-xl" />
           ))}
         </div>
      </div>
    );
  }

  if (!stats) return null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight mb-2">Analytics</h1>
        <p className="text-muted-foreground text-sm">Aggregated telemetry data and fouling statistics.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6">
        <Card className="border-border bg-card/50 shadow-sm relative overflow-hidden">
          <div className="absolute top-0 right-0 p-4 opacity-10">
             <Activity className="w-16 h-16 text-primary" />
          </div>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-mono text-muted-foreground uppercase tracking-wider">Total Scans</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-4xl font-bold font-mono">{stats.total}</div>
          </CardContent>
        </Card>

        <Card className="border-border bg-card/50 shadow-sm relative overflow-hidden">
          <div className="absolute top-0 right-0 p-4 opacity-10">
             <Target className="w-16 h-16 text-primary" />
          </div>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-mono text-muted-foreground uppercase tracking-wider">Avg Confidence</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-4xl font-bold font-mono">{stats.avgConfidence.toFixed(1)}%</div>
          </CardContent>
        </Card>

        <Card className="border-border bg-card/50 shadow-sm col-span-1 xl:col-span-2">
           <CardHeader className="pb-2">
            <CardTitle className="text-sm font-mono text-muted-foreground uppercase tracking-wider">Severity Distribution</CardTitle>
          </CardHeader>
          <CardContent>
             <div className="flex h-4 rounded-full overflow-hidden mb-4 mt-2">
               <div style={{ width: `${stats.cleanRate}%` }} className="bg-green-500 transition-all" />
               <div style={{ width: `${stats.mediumRate}%` }} className="bg-amber-500 transition-all" />
               <div style={{ width: `${stats.heavyRate}%` }} className="bg-red-500 transition-all" />
             </div>
             <div className="flex justify-between text-xs font-mono text-muted-foreground mt-2">
               <span>CLEAN: {stats.cleanRate.toFixed(1)}%</span>
               <span>MEDIUM: {stats.mediumRate.toFixed(1)}%</span>
               <span>HEAVY: {stats.heavyRate.toFixed(1)}%</span>
             </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
         <Card className="border-green-500/20 bg-green-500/5">
           <CardContent className="p-6 flex items-center justify-between">
              <div>
                <p className="text-sm font-mono text-green-500/80 uppercase tracking-wider mb-1">Clean State</p>
                <p className="text-3xl font-bold text-green-500 font-mono">{stats.clean}</p>
              </div>
              <CheckCircle2 className="w-10 h-10 text-green-500/50" />
           </CardContent>
         </Card>
         <Card className="border-amber-500/20 bg-amber-500/5">
           <CardContent className="p-6 flex items-center justify-between">
              <div>
                <p className="text-sm font-mono text-amber-500/80 uppercase tracking-wider mb-1">Medium Fouling</p>
                <p className="text-3xl font-bold text-amber-500 font-mono">{stats.medium}</p>
              </div>
              <AlertTriangle className="w-10 h-10 text-amber-500/50" />
           </CardContent>
         </Card>
         <Card className="border-red-500/20 bg-red-500/5">
           <CardContent className="p-6 flex items-center justify-between">
              <div>
                <p className="text-sm font-mono text-red-500/80 uppercase tracking-wider mb-1">Heavy Fouling</p>
                <p className="text-3xl font-bold text-red-500 font-mono">{stats.heavy}</p>
              </div>
              <ShieldAlert className="w-10 h-10 text-red-500/50" />
           </CardContent>
         </Card>
      </div>
    </div>
  );
}

import { useGetPredictionHistory, useDeletePrediction, getGetPredictionHistoryQueryKey, getGetFoulingStatsQueryKey } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { format } from "date-fns";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Trash2, AlertCircle, Clock, CheckCircle2, AlertTriangle, ShieldAlert } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { Skeleton } from "@/components/ui/skeleton";

export default function History() {
  const queryClient = useQueryClient();
  const { data: history, isLoading } = useGetPredictionHistory({
    query: { queryKey: getGetPredictionHistoryQueryKey() }
  });
  const deleteMutation = useDeletePrediction();

  const handleDelete = (id: number) => {
    if (confirm("Are you sure you want to delete this record?")) {
      deleteMutation.mutate(
        { id },
        {
          onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: getGetPredictionHistoryQueryKey() });
            queryClient.invalidateQueries({ queryKey: getGetFoulingStatsQueryKey() });
          }
        }
      );
    }
  };

  const getSeverityBadge = (severity: string) => {
    switch (severity) {
      case "CLEAN":
        return <Badge className="bg-green-500/20 text-green-500 hover:bg-green-500/30 border-green-500/50 font-mono"><CheckCircle2 className="w-3 h-3 mr-1" /> CLEAN</Badge>;
      case "MEDIUM":
        return <Badge className="bg-amber-500/20 text-amber-500 hover:bg-amber-500/30 border-amber-500/50 font-mono"><AlertTriangle className="w-3 h-3 mr-1" /> MEDIUM</Badge>;
      case "HEAVY":
        return <Badge className="bg-red-500/20 text-red-500 hover:bg-red-500/30 border-red-500/50 font-mono"><ShieldAlert className="w-3 h-3 mr-1" /> HEAVY</Badge>;
      default:
        return <Badge variant="outline">{severity}</Badge>;
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight mb-2">Scan History</h1>
        <p className="text-muted-foreground text-sm">Historical record of all column diagnostic scans.</p>
      </div>

      <Card className="border-border bg-card/50 shadow-lg">
        <CardHeader className="border-b border-border bg-muted/30">
          <CardTitle className="text-lg flex items-center gap-2">
            <Clock className="w-5 h-5 text-primary" />
            Diagnostic Logs
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {isLoading ? (
             <div className="p-6 space-y-4">
               {[1, 2, 3, 4, 5].map(i => (
                 <Skeleton key={i} className="h-12 w-full bg-muted/50" />
               ))}
             </div>
          ) : !history || history.length === 0 ? (
            <div className="p-12 text-center text-muted-foreground flex flex-col items-center">
              <AlertCircle className="w-12 h-12 mb-4 opacity-20" />
              <p className="font-mono text-sm tracking-widest">NO LOGS FOUND</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader className="bg-muted/50">
                  <TableRow className="hover:bg-transparent border-border">
                    <TableHead className="font-mono text-xs text-muted-foreground">TIMESTAMP</TableHead>
                    <TableHead className="font-mono text-xs text-muted-foreground">SEVERITY</TableHead>
                    <TableHead className="font-mono text-xs text-muted-foreground">CONFIDENCE</TableHead>
                    <TableHead className="font-mono text-xs text-muted-foreground">SENSORS (P/T/F)</TableHead>
                    <TableHead className="font-mono text-xs text-muted-foreground">CLEAN REQ</TableHead>
                    <TableHead className="text-right font-mono text-xs text-muted-foreground">ACTION</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {history.map((record) => (
                    <TableRow key={record.id} className="border-border border-b hover:bg-muted/30 transition-colors">
                      <TableCell className="font-mono text-sm">
                        {format(new Date(record.createdAt), "yyyy-MM-dd HH:mm:ss")}
                      </TableCell>
                      <TableCell>
                        {getSeverityBadge(record.severity)}
                      </TableCell>
                      <TableCell className="font-mono">
                        {record.confidence}%
                      </TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground">
                        {record.pressureDrop.toFixed(2)}b / {record.temperature.toFixed(1)}&deg;C / {record.flowRate}L
                      </TableCell>
                      <TableCell>
                        {record.cleaningRequired ? (
                          <span className="text-red-500 font-mono text-sm font-bold">YES</span>
                        ) : (
                          <span className="text-green-500 font-mono text-sm">NO</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                          onClick={() => handleDelete(record.id)}
                          disabled={deleteMutation.isPending}
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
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

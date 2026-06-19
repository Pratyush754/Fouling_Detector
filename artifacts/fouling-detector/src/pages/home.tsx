import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { usePredictFouling, getGetPredictionHistoryQueryKey, getGetFoulingStatsQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Activity, AlertTriangle, CheckCircle2, ChevronRight, Droplets, Gauge, ShieldAlert, Thermometer, Timer, Loader2 } from "lucide-react";
import { Progress } from "@/components/ui/progress";

const formSchema = z.object({
  pressureDrop: z.coerce.number().min(0, "Must be >= 0"),
  temperature: z.coerce.number().min(0, "Must be >= 0"),
  flowRate: z.coerce.number().min(0, "Must be >= 0"),
  operatingHours: z.coerce.number().min(0, "Must be >= 0"),
  productionRate: z.coerce.number().min(0).max(100, "Must be <= 100"),
});

export default function Home() {
  const queryClient = useQueryClient();
  const predictFouling = usePredictFouling();
  const [result, setResult] = useState<any>(null);

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      pressureDrop: 0,
      temperature: 0,
      flowRate: 0,
      operatingHours: 0,
      productionRate: 100,
    },
  });

  function onSubmit(values: z.infer<typeof formSchema>) {
    predictFouling.mutate(
      { data: values },
      {
        onSuccess: (data) => {
          setResult(data);
          queryClient.invalidateQueries({ queryKey: getGetPredictionHistoryQueryKey() });
          queryClient.invalidateQueries({ queryKey: getGetFoulingStatsQueryKey() });
        },
      }
    );
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-8 items-start">
      <div className="xl:col-span-5 space-y-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight mb-2">Column Scanner</h1>
          <p className="text-muted-foreground text-sm">Enter current sensor telemetry to predict latex fouling severity.</p>
        </div>

        <Card className="border-border bg-card/50 shadow-lg">
          <CardHeader className="border-b border-border pb-4 bg-muted/30">
            <CardTitle className="text-lg flex items-center gap-2">
              <Activity className="w-5 h-5 text-primary" />
              Sensor Telemetry
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-6">
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <FormField
                    control={form.control}
                    name="pressureDrop"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="flex items-center gap-2 text-xs font-mono">
                          <Gauge className="w-3.5 h-3.5 text-muted-foreground" />
                          Pressure Drop (bar)
                        </FormLabel>
                        <FormControl>
                          <Input type="number" step="0.01" className="font-mono bg-background" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="temperature"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="flex items-center gap-2 text-xs font-mono">
                          <Thermometer className="w-3.5 h-3.5 text-muted-foreground" />
                          Temp (&deg;C)
                        </FormLabel>
                        <FormControl>
                          <Input type="number" step="0.1" className="font-mono bg-background" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="flowRate"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="flex items-center gap-2 text-xs font-mono">
                          <Droplets className="w-3.5 h-3.5 text-muted-foreground" />
                          Flow (L/h)
                        </FormLabel>
                        <FormControl>
                          <Input type="number" step="1" className="font-mono bg-background" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="productionRate"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="flex items-center gap-2 text-xs font-mono">
                          <Activity className="w-3.5 h-3.5 text-muted-foreground" />
                          Prod Rate (%)
                        </FormLabel>
                        <FormControl>
                          <Input type="number" step="1" className="font-mono bg-background" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="operatingHours"
                    render={({ field }) => (
                      <FormItem className="col-span-2">
                        <FormLabel className="flex items-center gap-2 text-xs font-mono">
                          <Timer className="w-3.5 h-3.5 text-muted-foreground" />
                          Operating Hours (since last clean)
                        </FormLabel>
                        <FormControl>
                          <Input type="number" step="1" className="font-mono bg-background" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
                <div className="pt-4">
                  <Button type="submit" className="w-full font-bold tracking-wide" size="lg" disabled={predictFouling.isPending}>
                    {predictFouling.isPending ? (
                      <><Loader2 className="w-5 h-5 mr-2 animate-spin" /> ANALYZING...</>
                    ) : (
                      <><Activity className="w-5 h-5 mr-2" /> RUN DIAGNOSTIC</>
                    )}
                  </Button>
                </div>
              </form>
            </Form>
          </CardContent>
        </Card>
      </div>

      <div className="xl:col-span-7">
        {result ? (
          <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
            <div>
              <h2 className="text-2xl font-bold tracking-tight mb-2">Analysis Result</h2>
              <p className="text-muted-foreground text-sm">Diagnostic complete. Review recommendations below.</p>
            </div>
            <Card className={`border-2 ${
              result.severity === 'CLEAN' ? 'border-green-500/50 bg-green-500/5' :
              result.severity === 'MEDIUM' ? 'border-amber-500/50 bg-amber-500/5' :
              'border-red-500/50 bg-red-500/5'
            } shadow-lg overflow-hidden`}>
              <div className={`h-2 w-full ${
                result.severity === 'CLEAN' ? 'bg-green-500' :
                result.severity === 'MEDIUM' ? 'bg-amber-500' :
                'bg-red-500'
              }`} />
              <CardContent className="p-8">
                <div className="flex items-start justify-between mb-8">
                  <div>
                    <div className="text-sm font-mono text-muted-foreground mb-1 uppercase">Fouling Severity</div>
                    <div className={`text-5xl font-black tracking-tight ${
                      result.severity === 'CLEAN' ? 'text-green-500' :
                      result.severity === 'MEDIUM' ? 'text-amber-500' :
                      'text-red-500'
                    }`}>
                      {result.severity}
                    </div>
                  </div>
                  <div className="text-right">
                     <div className="text-sm font-mono text-muted-foreground mb-1 uppercase">Confidence</div>
                     <div className="text-4xl font-bold font-mono">{result.confidence}%</div>
                  </div>
                </div>

                <div className="space-y-6">
                  <div>
                     <div className="flex justify-between text-xs font-mono text-muted-foreground mb-2">
                       <span>Model Confidence</span>
                       <span>{result.confidence}/100</span>
                     </div>
                     <Progress value={result.confidence} className="h-2" />
                  </div>

                  <div className="bg-background/50 rounded-lg p-5 border border-border">
                     <h4 className="text-sm font-mono text-muted-foreground uppercase mb-3 flex items-center gap-2">
                       <ChevronRight className="w-4 h-4" /> Recommendation
                     </h4>
                     <p className="text-lg font-medium text-foreground leading-relaxed">
                       {result.recommendation}
                     </p>
                  </div>

                  {result.cleaningRequired && (
                    <div className="grid grid-cols-2 gap-4">
                       <div className="bg-red-500/10 border border-red-500/20 rounded-lg p-4">
                         <div className="text-xs font-mono text-red-400 mb-1">REQ_HYDRO_PRESSURE</div>
                         <div className="text-2xl font-bold text-red-500 font-mono">{result.hydroPressure} BAR</div>
                       </div>
                       <div className="bg-red-500/10 border border-red-500/20 rounded-lg p-4">
                         <div className="text-xs font-mono text-red-400 mb-1">EST_DOWNTIME</div>
                         <div className="text-2xl font-bold text-red-500 font-mono">{result.estimatedDowntime || "N/A"}</div>
                       </div>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        ) : (
          <div className="h-full flex items-center justify-center min-h-[400px]">
            <div className="text-center space-y-4 text-muted-foreground">
              <div className="w-24 h-24 mx-auto rounded-full bg-muted/50 border border-border flex items-center justify-center">
                <ShieldAlert className="w-10 h-10 opacity-20" />
              </div>
              <div>
                <h3 className="font-mono text-sm tracking-widest">AWAITING TELEMETRY</h3>
                <p className="text-sm opacity-60">Run a diagnostic to view predictions</p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

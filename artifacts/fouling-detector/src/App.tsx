import { Switch, Route, Router as WouterRouter, Link, useLocation } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Activity, BarChart3, Clock, LayoutDashboard, Settings2, AlertTriangle, Bot, Radio } from "lucide-react";
import NotFound from "@/pages/not-found";
import Home from "@/pages/home";
import History from "@/pages/history";
import Stats from "@/pages/stats";
import Robot from "@/pages/robot";
import Mission from "@/pages/mission";

const queryClient = new QueryClient();

function Layout({ children }: { children: React.ReactNode }) {
  const [location] = useLocation();

  const navItems = [
    { href: "/", label: "Dashboard", icon: LayoutDashboard },
    { href: "/history", label: "Scan History", icon: Clock },
    { href: "/stats", label: "Analytics", icon: BarChart3 },
    { href: "/robot", label: "Robot Control", icon: Bot },
    { href: "/mission", label: "Mission Monitor", icon: Radio },
  ];

  return (
    <div className="flex min-h-screen w-full bg-background flex-col md:flex-row">
      <aside className="w-full md:w-64 border-r border-border bg-sidebar shrink-0 flex flex-col">
        <div className="h-16 flex items-center px-6 border-b border-sidebar-border bg-sidebar">
          <div className="flex items-center gap-2 text-sidebar-primary font-bold text-lg tracking-tight">
            <Activity className="w-5 h-5" />
            <span>FOULING_DETECTOR</span>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto py-4 px-3 flex flex-col gap-1">
          <div className="px-3 text-xs font-mono text-muted-foreground uppercase mb-2 tracking-wider">System View</div>
          {navItems.map((item) => {
            const active = location === item.href;
            return (
              <Link key={item.href} href={item.href} className={`flex items-center gap-3 px-3 py-2.5 rounded-sm text-sm font-medium transition-colors ${active ? 'bg-sidebar-primary text-sidebar-primary-foreground' : 'text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'}`}>
                <item.icon className="w-4 h-4" />
                {item.label}
              </Link>
            );
          })}
        </div>
        <div className="p-4 border-t border-sidebar-border">
          <div className="flex items-center gap-2 text-xs font-mono text-muted-foreground">
            <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
            <span>SYS_ONLINE</span>
          </div>
        </div>
      </aside>
      <main className="flex-1 flex flex-col min-h-0 overflow-hidden">
        <header className="h-16 border-b border-border bg-card flex items-center px-6 shrink-0 justify-between">
          <div className="font-mono text-sm text-muted-foreground">
            LATEX_COLUMN_MONITOR // UNIT_04
          </div>
          <div className="flex items-center gap-4">
             <div className="flex items-center gap-2 bg-muted px-3 py-1.5 rounded text-sm font-mono border border-border shadow-inner">
               <Settings2 className="w-4 h-4 text-muted-foreground" />
               <span>CONFIG: STD_OP</span>
             </div>
          </div>
        </header>
        <div className="flex-1 overflow-y-auto p-6 md:p-8">
          <div className="max-w-6xl mx-auto">
            {children}
          </div>
        </div>
      </main>
    </div>
  );
}

function Router() {
  return (
    <Switch>
      <Route path="/" component={Home} />
      <Route path="/history" component={History} />
      <Route path="/stats" component={Stats} />
      <Route path="/robot" component={Robot} />
      <Route path="/mission" component={Mission} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <Layout>
            <Router />
          </Layout>
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;

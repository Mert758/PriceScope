import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Component, lazy, type ReactNode, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { HashRouter } from "react-router-dom";
import "./index.css";
import { ThemeProvider } from "./lib/theme.tsx";
import { ToastProvider } from "./lib/toast.tsx";

// Without a database only the website is built. The check is written out so the bundler can drop the application.
const Root = lazy(() => import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY ? import("./App.tsx").then((m) => ({ default: m.Root })) : import("./office/Site.tsx"));

class Guard extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  render() { return this.state.error ? <div className="p-10"><h1 className="text-xl font-semibold">This page stopped working</h1><p className="mt-2">{this.state.error.message}</p><button className="link mt-4" onClick={() => location.reload()}>Reload the page</button></div> : this.props.children; }
}
const client = new QueryClient({ defaultOptions: { queries: { staleTime: 5000, retry: 1 } } });
createRoot(document.getElementById("root")!).render(<StrictMode><Guard><QueryClientProvider client={client}><ThemeProvider><ToastProvider><HashRouter><Suspense fallback={null}><Root /></Suspense></HashRouter></ToastProvider></ThemeProvider></QueryClientProvider></Guard></StrictMode>);

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import './styles.css'
import { initBackend } from './lib/db'
import { SessionProvider } from './lib/session'
import { App } from './App'

const client = new QueryClient({ defaultOptions: { queries: { staleTime: 20_000, retry: 1, refetchOnWindowFocus: true } } })
await initBackend()
createRoot(document.getElementById('root')!).render(<StrictMode><QueryClientProvider client={client}><SessionProvider><App /></SessionProvider></QueryClientProvider></StrictMode>)

import { createRoot } from "react-dom/client"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import App from "./app/App.tsx"
import "./styles/index.css"
import { Startup } from "./app/Startup"
import { PersonalSplash } from "./features/startup/components/PersonalSplash"

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 30,
      retry: 1,
    },
  },
})

const root = document.getElementById('root');
if (root) createRoot(root).render(
  <QueryClientProvider client={queryClient}>
    <Startup>
      <PersonalSplash><App /></PersonalSplash>
    </Startup>
  </QueryClientProvider>,
);

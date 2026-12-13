import { QueryClient, QueryClientProvider, onlineManager } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { router } from "@/app/router";

if (typeof navigator !== "undefined" && !navigator.onLine) {
  onlineManager.setOnline(false);
}

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 60_000 } } });

export function App() {
  return (
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </StrictMode>
  );
}

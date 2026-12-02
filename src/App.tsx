import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { PlatformProvider } from "@/context/PlatformContext";
import { AppLayout } from "@/app/AppLayout";

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <PlatformProvider>
        <AppLayout />
      </PlatformProvider>
    </QueryClientProvider>
  );
}

export default App;

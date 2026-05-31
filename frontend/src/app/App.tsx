import { RouterProvider } from "react-router";
import { router } from "./routes";
import { AuthProvider } from "./contexts/AuthContext";
import { StudioProvider } from "./contexts/StudioContext";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { PageLoadingProvider } from "./components/TopProgress";

function App() {
  return (
    <ErrorBoundary>
      <PageLoadingProvider>
        <AuthProvider>
          <StudioProvider>
            <RouterProvider router={router} />
          </StudioProvider>
        </AuthProvider>
      </PageLoadingProvider>
    </ErrorBoundary>
  );
}

export default App;

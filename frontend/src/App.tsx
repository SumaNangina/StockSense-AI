import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { SettingsProvider } from "./hooks/useSettings";
import { TerminalLayout } from "./layouts/TerminalLayout";
import { ExplorePage } from "./pages/ExplorePage";
import { ModelInsightsPage } from "./pages/ModelInsightsPage";
import { OverviewPage } from "./pages/OverviewPage";
import { PredictionsPage } from "./pages/PredictionsPage";
import { SettingsPage } from "./pages/SettingsPage";
import { StockDetailPage } from "./pages/StockDetailPage";
import { WatchlistPage } from "./pages/WatchlistPage";

export default function App() {
  return (
    <SettingsProvider>
      <BrowserRouter>
        <TerminalLayout>
          <Routes>
            <Route path="/" element={<OverviewPage />} />
            <Route path="/explore" element={<ExplorePage />} />
            <Route path="/stocks" element={<StockDetailPage />} />
            <Route path="/stocks/:ticker" element={<StockDetailPage />} />
            <Route path="/predictions" element={<PredictionsPage />} />
            <Route path="/predictions/:ticker" element={<PredictionsPage />} />
            <Route path="/models" element={<ModelInsightsPage />} />
            <Route path="/models/:ticker" element={<ModelInsightsPage />} />
            <Route path="/watchlist" element={<WatchlistPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </TerminalLayout>
      </BrowserRouter>
    </SettingsProvider>
  );
}

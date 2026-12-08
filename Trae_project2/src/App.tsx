import { useEffect } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { HomePage } from "./pages/HomePage";
import { PracticePage } from "./pages/PracticePage";
import { RealPracticePage } from "./pages/RealPracticePage";
import { ReportPage } from "./pages/ReportPage";
import { SessionReportPage } from "./pages/SessionReportPage";
import { SessionComparePage } from "./pages/SessionComparePage";
import { ComparePage } from "./pages/ComparePage";
import { DataFeedbackPage } from "./pages/DataFeedbackPage";
import { PrivacyPage } from "./pages/PrivacyPage";

function ScrollToTop() {
  const { pathname, search } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [pathname, search]);
  return null;
}

export default function App() {
  return (
    <>
      <ScrollToTop />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/practice" element={<PracticePage />} />
        <Route path="/practice/:sessionId" element={<RealPracticePage />} />
        <Route path="/report" element={<ReportPage />} />
        <Route path="/report/:sessionId" element={<SessionReportPage />} />
        <Route path="/compare" element={<ComparePage />} />
        <Route path="/compare/:sessionId" element={<SessionComparePage />} />
        <Route path="/settings" element={<DataFeedbackPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}

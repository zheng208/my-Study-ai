import { lazy, Suspense, useEffect } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";

const HomePage = lazy(() =>
  import("./pages/HomePage").then((module) => ({ default: module.HomePage })),
);
const PracticePage = lazy(() =>
  import("./pages/PracticePage").then((module) => ({ default: module.PracticePage })),
);
const RealPracticePage = lazy(() =>
  import("./pages/RealPracticePage").then((module) => ({
    default: module.RealPracticePage,
  })),
);
const ReportPage = lazy(() =>
  import("./pages/ReportPage").then((module) => ({ default: module.ReportPage })),
);
const SessionReportPage = lazy(() =>
  import("./pages/SessionReportPage").then((module) => ({
    default: module.SessionReportPage,
  })),
);
const ComparePage = lazy(() =>
  import("./pages/ComparePage").then((module) => ({ default: module.ComparePage })),
);
const SessionComparePage = lazy(() =>
  import("./pages/SessionComparePage").then((module) => ({
    default: module.SessionComparePage,
  })),
);
const DataFeedbackPage = lazy(() =>
  import("./pages/DataFeedbackPage").then((module) => ({
    default: module.DataFeedbackPage,
  })),
);
const PrivacyPage = lazy(() =>
  import("./pages/PrivacyPage").then((module) => ({ default: module.PrivacyPage })),
);
const AboutPage = lazy(() =>
  import("./pages/AboutPage").then((module) => ({ default: module.AboutPage })),
);

function ScrollToTop() {
  const { pathname, search } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [pathname, search]);
  return null;
}

function RouteFallback() {
  return (
    <div className="page-shell route-loading" role="status" aria-live="polite">
      正在加载页面…
    </div>
  );
}

export default function App() {
  return (
    <>
      <ScrollToTop />
      <Suspense fallback={<RouteFallback />}>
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
          <Route path="/about" element={<AboutPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </>
  );
}

import { lazy, Suspense } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import Layout from "./components/Layout.jsx";
import ProtectedRoute from "./components/ProtectedRoute.jsx";
import { AuthProvider } from "./context/AuthContext.jsx";
import { LanguageProvider, useLanguage } from "./context/LanguageContext.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import Home from "./pages/Home.jsx";
import Login from "./pages/Login.jsx";
import Register from "./pages/Register.jsx";
import RoadmapCreate from "./pages/RoadmapCreate.jsx";
import RoadmapDetail from "./pages/RoadmapDetail.jsx";

const Analyzer = lazy(() => import("./Analyzer.jsx"));

export default function App() {
  return <LanguageProvider><AppRoutes /></LanguageProvider>;
}

function AppRoutes() {
  const { site } = useLanguage();
  return <BrowserRouter><AuthProvider><Routes><Route element={<Layout />}>
    <Route index element={<Home />} />
    <Route path="login" element={<Login />} />
    <Route path="register" element={<Register />} />
    <Route path="analyzer" element={<Suspense fallback={<p role="status">{site.loadingAnalyzer}</p>}><Analyzer /></Suspense>} />
    <Route path="dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
    <Route path="roadmaps/new" element={<ProtectedRoute><RoadmapCreate /></ProtectedRoute>} />
    <Route path="roadmaps/:id/edit" element={<ProtectedRoute><RoadmapCreate /></ProtectedRoute>} />
    <Route path="roadmaps/:id" element={<RoadmapDetail />} />
    <Route path="*" element={<main className="page"><h1>{site.pageNotFound}</h1></main>} />
  </Route></Routes></AuthProvider></BrowserRouter>;
}

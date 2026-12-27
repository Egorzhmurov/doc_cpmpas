import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import { useLanguage } from "../context/LanguageContext.jsx";

export default function ProtectedRoute({ children }) {
  const { user, loading, sessionError, refresh } = useAuth();
  const { site } = useLanguage();
  const location = useLocation();
  if (loading) return <p role="status">{site.loadingSession}</p>;
  if (sessionError) return <div role="alert" className="error-box">{site.sessionError} {sessionError} <button type="button" onClick={refresh}>{site.retry}</button></div>;
  if (!user) return <Navigate to="/login" state={{ from: location }} replace />;
  return children;
}

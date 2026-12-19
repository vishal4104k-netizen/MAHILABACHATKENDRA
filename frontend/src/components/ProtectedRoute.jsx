import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function ProtectedRoute({ children, requiredPermissions = [] }) {
  const { isAuthenticated, loading, hasPermission } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-600 text-sm">
        Loading session...
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (requiredPermissions.length > 0 && !hasPermission(...requiredPermissions)) {
    return (
      <div className="bg-white rounded-xl border border-rose-200 p-6 text-center max-w-md mx-auto mt-10">
        <h2 className="text-lg font-semibold text-rose-700">Access Denied</h2>
        <p className="text-sm text-slate-600 mt-1">
          You do not have permission to view this page.
        </p>
      </div>
    );
  }

  return children;
}

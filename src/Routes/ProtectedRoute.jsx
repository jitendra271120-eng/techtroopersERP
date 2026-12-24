import { Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import AuthLoader from "../Components/AuthLoader";

const ProtectedRoute = ({ allowedRoles, children }) => {
  const { user, loading } = useAuth();
  const role = localStorage.getItem("role");

  // ⏳ WAIT until Firebase finishes checking session
  if (loading) {
    return <AuthLoader />;
  }

  // ❌ Not logged in
  if (!user) {
    return <Navigate to="/login" replace />;
  }

  // ❌ Role missing or not allowed
  if (!role || !allowedRoles.includes(role)) {
    return <Navigate to="/unauthorized" replace />;
  }

  // ✅ OK
  return children;
};

export default ProtectedRoute;

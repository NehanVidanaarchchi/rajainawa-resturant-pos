import {
  Navigate,
  Outlet,
} from "react-router-dom";

import { LoaderCircle } from "lucide-react";

import { useAuth } from "../context/useAuth";
import { staffHome, staffRoles } from "./staffRoutes";

export default function ProtectedRoute({
  allowedRoles = [],
}) {
  const {
    user,
    profile,
    loading,
  } = useAuth();

  if (loading) {
    return (
      <div className="auth-loading" role="status">
        <LoaderCircle
          className="auth-spinner"
          size={30}
        />

        <p>Verifying access...</p>
      </div>
    );
  }

  if (!user || !profile || !staffRoles.includes(profile.role)) {
    return <Navigate to="/login" replace />;
  }

  if (
    allowedRoles.length > 0 &&
    !allowedRoles.includes(profile.role)
  ) {
    return (
      <Navigate
        to={staffHome[profile.role]}
        replace
      />
    );
  }

  return <Outlet />;
}

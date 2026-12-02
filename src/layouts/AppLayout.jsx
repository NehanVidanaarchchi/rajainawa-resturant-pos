import { useEffect, useState } from "react";
import { Outlet } from "react-router-dom";

import Sidebar from "../components/layout/Sidebar";
import Topbar from "../components/layout/Topbar";

import useNetwork from "../hooks/useNetwork";
import { useAuth } from "../context/useAuth";

import { WifiOff } from "lucide-react";

import "../styles/layout.css";

export default function AppLayout() {
  const [mobileOpen, setMobileOpen] =
    useState(false);

  const isOnline = useNetwork();
  const { profile } = useAuth();

  useEffect(() => {
    if (!mobileOpen) return;
    function handleEscape(event) {
      if (event.key === "Escape") setMobileOpen(false);
    }
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [mobileOpen]);

  return (
    <div className="app-shell">
      <Sidebar
        mobileOpen={mobileOpen}
        onClose={() => setMobileOpen(false)}
      />

      <div className="app-main">
        <Topbar
          mobileOpen={mobileOpen}
          isOnline={isOnline}
          onMenuClick={() =>
            setMobileOpen(true)
          }
        />

        {!isOnline && (
          <div className="offline-banner">
            <WifiOff size={17} />

            <span>
              No internet connection.
              Cloud data may not be up to date.
            </span>
          </div>
        )}

        <main className="app-content">
          {profile.fromCache && (
            <p className="offline-banner" role="status">Using your locally cached staff profile.</p>
          )}
          <Outlet />
        </main>
      </div>
    </div>
  );
}

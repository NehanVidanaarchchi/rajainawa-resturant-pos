import { useEffect, useState, useSyncExternalStore } from "react";
import { Outlet, useLocation } from "react-router-dom";

import Sidebar from "../components/layout/Sidebar";
import Topbar from "../components/layout/Topbar";
import FullscreenLock from "../components/layout/FullscreenLock";

import useNetwork from "../hooks/useNetwork";
import { useAuth } from "../context/useAuth";
import { canEnterPOSFullscreen } from "../utils/posFullscreen";

import { WifiOff } from "lucide-react";

import "../styles/layout.css";

function subscribeFullscreen(notify) {
  document.addEventListener("fullscreenchange", notify);
  return () => document.removeEventListener("fullscreenchange", notify);
}

function isWorkspaceFullscreen() {
  return document.fullscreenElement === document.documentElement;
}

export default function AppLayout() {
  const { pathname } = useLocation();
  const isAdminArea = pathname === "/admin" || pathname.startsWith("/admin/");
  const [mobileOpen, setMobileOpen] =
    useState(false);
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem("pos.sidebarCollapsed") === "true";
    } catch {
      return false;
    }
  });
  const toggleSidebar = () => setCollapsed((value) => !value);

  useEffect(() => {
    try {
      localStorage.setItem("pos.sidebarCollapsed", String(collapsed));
    } catch {
      // The sidebar still works when storage is unavailable.
    }
  }, [collapsed]);

  const isOnline = useNetwork();
  const { profile } = useAuth();
  const fullscreen = useSyncExternalStore(subscribeFullscreen, isWorkspaceFullscreen, () => false);
  const locked = ["cashier", "kitchen"].includes(profile.role) &&
    canEnterPOSFullscreen() && !fullscreen;

  useEffect(() => {
    if (!mobileOpen) return;
    document.querySelector("#workspace-sidebar .sidebar-close")?.focus();
    const desktop = window.matchMedia("(min-width: 901px)");
    function handleResize(event) {
      if (event.matches) setMobileOpen(false);
    }
    function handleEscape(event) {
      if (event.key === "Escape") setMobileOpen(false);
    }
    window.addEventListener("keydown", handleEscape);
    desktop.addEventListener("change", handleResize);
    return () => {
      window.removeEventListener("keydown", handleEscape);
      desktop.removeEventListener("change", handleResize);
      requestAnimationFrame(() => {
        const target = desktop.matches ? document.querySelector("#workspace-sidebar a[aria-current='page']")
          : document.querySelector(".mobile-menu-button");
        target?.focus();
      });
    };
  }, [mobileOpen]);

  return (
    <div className={["app-shell", collapsed && "sidebar-collapsed", isAdminArea && "admin-theme"].filter(Boolean).join(" ")}>
      <a href="#main-content" className="skip-link" tabIndex={mobileOpen ? -1 : undefined}>
        Skip to main content
      </a>
      <Sidebar
        collapsed={collapsed}
        onToggle={toggleSidebar}
        mobileOpen={mobileOpen}
        onClose={() => setMobileOpen(false)}
      />

      <div className="app-main" inert={mobileOpen}>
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

        <main id="main-content" className="app-content" tabIndex={-1}>
          {profile.fromCache && (
            <p className="offline-banner" role="status">Using your locally cached staff profile.</p>
          )}
          <Outlet />
        </main>
      </div>
      {locked && <FullscreenLock />}
    </div>
  );
}

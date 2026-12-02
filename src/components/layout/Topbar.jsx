import {
  useEffect,
  useState,
} from "react";

import {
  Menu,
  Wifi,
  WifiOff,
  CalendarDays,
  UtensilsCrossed,
} from "lucide-react";

import { useLocation } from "react-router-dom";

import { useAuth } from "../../context/useAuth";

import { workspaceLinks } from "../../config/navigation";

export default function Topbar({ onMenuClick, mobileOpen, isOnline }) {
  const { profile } = useAuth();

  const location = useLocation();

  const [date, setDate] = useState(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => {
      setDate(new Date());
    }, 15000);

    return () => clearInterval(timer);
  }, []);

  const currentPage = workspaceLinks(profile.role).find(
    (link) => link.path === location.pathname.replace(/\/+$/, "")
  );

  const formattedDate = date.toLocaleDateString(
    "en-GB",
    {
      timeZone: "Asia/Colombo",
      day: "numeric",
      month: "short",
      year: "numeric",
    }
  );

  const formattedTime = date.toLocaleTimeString(
    "en-GB",
    {
      timeZone: "Asia/Colombo",
      hour: "2-digit",
      minute: "2-digit",
    }
  );

  return (
    <header className="app-topbar">
      <div className="topbar-left">
        <button
          className="mobile-menu-button"
          type="button"
          aria-expanded={mobileOpen}
          aria-controls="workspace-sidebar"
          onClick={onMenuClick}
          aria-label="Open navigation"
        >
          <Menu size={23} />
        </button>

        <div className="topbar-mark" aria-hidden="true">
          <UtensilsCrossed size={19} />
        </div>
        <div>
          <span className="topbar-breadcrumb">
            Rajainawa
          </span>

          <h2>
            {currentPage?.label || "Workspace"}
          </h2>
        </div>
      </div>

      <div className="topbar-right">
        <div className="topbar-date">
          <CalendarDays size={18} />

          <span>
            {formattedDate} · {formattedTime}
          </span>
        </div>

        <div
          role="status"
          className={`connection-status ${
            isOnline ? "online" : "offline"
          }`}
        >
          {isOnline ? (
            <Wifi size={17} />
          ) : (
            <WifiOff size={17} />
          )}

          <span>
            {isOnline ? "Online" : "Offline"}
          </span>
        </div>
        <div className="topbar-account">
          <span className="topbar-avatar" aria-hidden="true">
            {(profile.name || profile.username || "Staff").trim().slice(0, 1).toUpperCase()}
          </span>
          <div>
            <strong>{profile.name || profile.username}</strong>
            <span>{profile.role}</span>
          </div>
        </div>
      </div>
    </header>
  );
}

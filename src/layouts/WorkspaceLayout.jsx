import { ChefHat, LayoutDashboard, LogOut, ReceiptText, UtensilsCrossed, Wifi, WifiOff } from "lucide-react";
import toast from "react-hot-toast";
import { NavLink, Outlet } from "react-router-dom";
import { useAuth } from "../context/useAuth";
import useNetwork from "../hooks/useNetwork";
import "../styles/workspace.css";

export default function WorkspaceLayout() {
  const { profile, logout } = useAuth();
  const isOnline = useNetwork();
  const ConnectionIcon = isOnline ? Wifi : WifiOff;
  const name = profile.name || profile.email || "Staff";

  return (
    <div className="workspace">
      <header className="workspace-header">
        <div className="workspace-brand">
          <span className="brand-mark"><UtensilsCrossed size={20} /></span>
          <div><strong>NeeZ POS</strong><small>Restaurant workspace</small></div>
        </div>
        <div className="workspace-account">
          <span className="network-label" data-online={isOnline} role="status">
            <ConnectionIcon size={15} /> {isOnline ? "Online" : "Offline"}
          </span>
          <div className="workspace-identity"><strong>{name}</strong><small>{profile.role}</small></div>
          <button
            className="logout-button"
            type="button"
            aria-label="Sign out"
            title="Sign out"
            onClick={() => logout().catch(() => toast.error("Unable to sign out. Please try again."))}
          >
            <LogOut size={18} />
          </button>
        </div>
      </header>
      <div className="workspace-body">
        <nav className="workspace-nav" aria-label="Workspace">
          {profile.role === "admin" && (
            <NavLink to="/admin" end><LayoutDashboard size={19} /> Overview</NavLink>
          )}
          {profile.role !== "kitchen" && (
            <NavLink to="/pos" end><ReceiptText size={19} /> Point of sale</NavLink>
          )}
          {profile.role !== "cashier" && (
            <NavLink to="/kitchen" end><ChefHat size={19} /> Kitchen</NavLink>
          )}
        </nav>
        <main className="workspace-content">
          {profile.fromCache && (
            <p className="workspace-notice" role="status">Using your locally cached staff profile.</p>
          )}
          <Outlet />
        </main>
      </div>
    </div>
  );
}

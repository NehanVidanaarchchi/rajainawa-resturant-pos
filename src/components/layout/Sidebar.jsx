import { NavLink } from "react-router-dom";
import toast from "react-hot-toast";

import {
  UtensilsCrossed,
  LogOut,
  X,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
} from "lucide-react";

import { useAuth } from "../../context/useAuth";
import { workspaceLinks } from "../../config/navigation";
import { appConfig } from "../../config/appConfig";
import useConfirm from "../../hooks/useConfirm";

export default function Sidebar({
  mobileOpen,
  onClose,
  collapsed,
  onToggle,
}) {
  const { profile, logout } = useAuth();

  const links = workspaceLinks(profile.role);
  const confirm = useConfirm();

  async function handleLogout() {
    if (!(await confirm({ title: "Sign out?", message: "Sign out of Rajainawa POS?",
      confirmText: "Sign out" }))) return;
    await logout().catch(() => toast.error("Unable to sign out. Please try again."));
  }

  async function handleUpdate() {
    if (!(await confirm({ title: "Apply POS update?",
      message: "Finish active transactions before applying the update.",
      confirmText: "Update now", cancelText: "Later" }))) return;
    await window.applyPOSUpdate().catch(() => toast.error("Could not apply the POS update."));
  }

  return (
    <>
      {mobileOpen && (
        <div
          className="sidebar-overlay"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        id="workspace-sidebar"
        className={`app-sidebar ${
          mobileOpen ? "mobile-open" : ""
        }`}
      >
        <div className="sidebar-brand">
          <div className="sidebar-logo">
            <UtensilsCrossed size={24} />
          </div>

          <div className="sidebar-brand-text">
            <h2>Rajainawa</h2>
            <span>RESTAURANT POS</span>
          </div>

          <button
            className="sidebar-close"
            type="button"
            onClick={onClose}
            aria-label="Close navigation"
          >
            <X size={20} />
          </button>
        </div>

        <nav id="main-navigation" className="sidebar-navigation" aria-label="Main navigation">
          {links.map((link) => (
            <NavLink
              key={link.path}
              to={link.path}
              end
              title={link.label}
              aria-label={link.label}
              onClick={onClose}
              className={({ isActive }) =>
                `sidebar-link ${
                  isActive ? "active" : ""
                }`
              }
            >
              <link.icon size={21} aria-hidden="true" />

              <span>{link.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <button className="sidebar-logout sidebar-update" type="button"
            title="Apply POS update" aria-label="Apply POS update" onClick={handleUpdate}>
            <RefreshCw size={17} />
            <span>Apply POS update</span>
          </button>
          <button className="sidebar-logout sidebar-toggle" type="button"
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-controls="main-navigation"
            aria-expanded={!collapsed}
            onClick={onToggle}>
            {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
            <span>Collapse sidebar</span>
          </button>
          <button
            className="sidebar-logout"
            type="button"
            title="Sign out"
            aria-label="Sign out"
            onClick={handleLogout}
          >
            <LogOut size={18} />
            <span>Sign out</span>
          </button>

          <div className="sidebar-credit">
            <strong>Powered by {appConfig.company}</strong>
            <br />
            <span>Version {appConfig.version}</span>
          </div>
        </div>
      </aside>
    </>
  );
}

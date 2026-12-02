import { NavLink } from "react-router-dom";
import toast from "react-hot-toast";

import {
  UtensilsCrossed,
  LogOut,
  X,
} from "lucide-react";

import { useAuth } from "../../context/useAuth";
import { workspaceLinks } from "../../config/navigation";
import { appConfig } from "../../config/appConfig";

export default function Sidebar({
  mobileOpen,
  onClose,
}) {
  const { profile, logout } = useAuth();

  const links = workspaceLinks(profile.role);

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

          <div>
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

        <nav className="sidebar-navigation" aria-label="Workspace">
          {links.map((link) => (
            <NavLink
              key={link.path}
              to={link.path}
              end
              onClick={onClose}
              className={({ isActive }) =>
                `sidebar-link ${
                  isActive ? "active" : ""
                }`
              }
            >
              <link.icon size={19} />

              <span>{link.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <button
            className="sidebar-logout"
            type="button"
            onClick={() => logout().catch(() => toast.error("Unable to sign out. Please try again."))}
          >
            <LogOut size={18} />
            Sign out
          </button>

          <div className="sidebar-credit">
            <strong>Powered by {appConfig.company}</strong>
            <br />
            <span>Version {appConfig.version}</span>
            <br />
            <button className="sidebar-logout" type="button"
              onClick={() => window.applyPOSUpdate().catch(() => toast.error("Could not apply the POS update."))}>
              Apply POS update
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}

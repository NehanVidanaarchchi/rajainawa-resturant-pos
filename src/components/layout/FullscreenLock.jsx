import { useState } from "react";
import { Maximize } from "lucide-react";
import ManagementDialog from "../ManagementDialog";
import { useAuth } from "../../context/useAuth";
import { enterPOSFullscreen } from "../../utils/posFullscreen";
import "../../styles/management.css";

export default function FullscreenLock() {
  const { logout } = useAuth();
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");

  async function restoreFullscreen() {
    setWorking(true);
    setError("");
    if (!(await enterPOSFullscreen())) {
      setError("Fullscreen could not be restored. Try again or sign out.");
    }
    setWorking(false);
  }

  async function signOut() {
    setWorking(true);
    setError("");
    try {
      await logout();
    } catch {
      setError("Unable to sign out. Please try again.");
      setWorking(false);
    }
  }

  return (
    <ManagementDialog label="Workspace paused" className="fullscreen-lock" busy>
      <header className="management-modal-header">
        <h2>Workspace paused</h2>
      </header>
      <div className="management-modal-body">
        <p>Return to fullscreen to continue using this workspace.</p>
        {error && <p className="management-error" role="alert">{error}</p>}
      </div>
      <footer className="management-modal-footer">
        <button type="button" className="management-secondary" disabled={working} onClick={signOut}>Sign out</button>
        <button type="button" className="management-primary" autoFocus disabled={working} onClick={restoreFullscreen}>
          <Maximize size={17} /> Restore fullscreen
        </button>
      </footer>
    </ManagementDialog>
  );
}

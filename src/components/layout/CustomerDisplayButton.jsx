import { Monitor } from "lucide-react";
import toast from "react-hot-toast";

const windowName = "rajainawa-customer-display";

export default function CustomerDisplayButton() {
  async function openDisplay() {
    const display = window.open("/customer-display", windowName, "popup,width=960,height=640");
    if (!display) {
      toast.error("Allow pop-ups for this site to open the customer display.");
      return;
    }

    display.focus();
    if (typeof window.getScreenDetails === "function" && window.screen.isExtended !== false) {
      try {
        const { currentScreen, screens } = await window.getScreenDetails();
        const target = screens.find((screen) => screen !== currentScreen);
        if (target && !display.closed) {
          display.moveTo(target.availLeft, target.availTop);
          display.resizeTo(target.availWidth, target.availHeight);
          return;
        }
      } catch {
        // Permission can be denied. The window remains available for manual placement.
      }
    }

    if (!display.closed) toast("Move the customer display window to the second screen.");
  }

  return (
    <button type="button" className="topbar-fullscreen customer-display-button"
      aria-label="Open customer display" title="Open customer display" onClick={openDisplay}>
      <Monitor size={19} aria-hidden="true" />
      <span>Customer display</span>
    </button>
  );
}

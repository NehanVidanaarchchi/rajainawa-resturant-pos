import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";

import toast, { Toaster } from "react-hot-toast";

import { registerSW } from "virtual:pwa-register";

import { AuthProvider } from "./context/AuthContext";


import { initializeLocalDB } from "./database/localDB";

import App from "./App";
import ConfirmProvider from "./components/common/ConfirmProvider";

import "@fontsource/plus-jakarta-sans/latin-400.css";
import "@fontsource/plus-jakarta-sans/latin-500.css";
import "@fontsource/plus-jakarta-sans/latin-600.css";
import "@fontsource/plus-jakarta-sans/latin-700.css";
import "./styles/global.css";
import "./styles/components.css";
import "./styles/accessibility.css";
import "./styles/wcag-overrides.css";
import "./styles/professional-ui.css";
import "./styles/admin-professional.css";
import "./styles/navigation.css";
import "./styles/responsive.css";
import "./styles/dialogs.css";

if (import.meta.env.DEV) {
  window.auditPOSAccessibility = async () => {
    const { default: axe } = await import("axe-core");
    const result = await axe.run({
      runOnly: ["wcag2a", "wcag2aa", "wcag2aaa", "wcag21a", "wcag21aa", "wcag22aa"],
    });
    console.table(result.violations.map(({ id, impact, nodes }) => ({
      rule: id, impact, elements: nodes.length,
    })));
    return result;
  };
}

/* LOCAL DATABASE */

initializeLocalDB();

/* PWA UPDATE */

const updateApp = registerSW({
  onNeedRefresh() {
    toast(
      "A POS update is ready. Apply it from the sidebar after finishing your transactions."
    );
  },
});

window.applyPOSUpdate = () => updateApp(true);

/* APPLICATION ROOT */

createRoot(
  document.getElementById("root")
).render(
  <StrictMode>

    <BrowserRouter>

      <AuthProvider>
        <ConfirmProvider>
          <App />
          <Toaster
            position="top-right"
            toastOptions={{
              duration: 3000,
              style: {
                background: "var(--surface)",
                color: "var(--text-primary)",
                border: "1px solid var(--border)",
                borderRadius: "10px",
                padding: "12px 16px",
                boxShadow: "var(--shadow-md)",
              },
              success: { iconTheme: { primary: "var(--primary)", secondary: "var(--surface)" } },
              error: { iconTheme: { primary: "var(--danger)", secondary: "var(--surface)" } },
            }}
          />
        </ConfirmProvider>
      </AuthProvider>

    </BrowserRouter>

  </StrictMode>
);

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";

import toast, { Toaster } from "react-hot-toast";

import { registerSW } from "virtual:pwa-register";

import { AuthProvider } from "./context/AuthContext";

import SyncProvider from "./components/common/SyncProvider";

import { initializeLocalDB } from "./database/localDB";

import App from "./App";

import "./styles/global.css";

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

window.applyPOSUpdate = async () => {
  const confirmed = window.confirm(
    "Complete active transactions and synchronize all pending orders before updating. Continue?"
  );

  if (confirmed) {
    await updateApp(true);
  }
};

/* APPLICATION ROOT */

createRoot(
  document.getElementById("root")
).render(
  <StrictMode>

    <BrowserRouter>

      <AuthProvider>

        <SyncProvider>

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
              },
            }}
          />

        </SyncProvider>

      </AuthProvider>

    </BrowserRouter>

  </StrictMode>
);
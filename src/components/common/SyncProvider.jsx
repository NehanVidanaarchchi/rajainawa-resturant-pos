import {
  useEffect,
  useRef,
} from "react";

import { useAuth } from "../../context/useAuth";

import useNetwork from "../../hooks/useNetwork";

/* =====================================
   SYNCHRONIZATION CONFIGURATION
===================================== */

// Enable this only after syncService.js
// has been migrated away from Cloud Functions.

const SYNC_ENABLED = false;

const SYNC_INTERVAL = 10000;

/* =====================================
   SYNC PROVIDER
===================================== */

export default function SyncProvider({
  children,
}) {
  const {
    user,
    profile,
    loading,
  } = useAuth();

  const isOnline = useNetwork();

  const syncingRef = useRef(false);

  const uid = user?.uid;

  const restaurantId =
    profile?.restaurantId;

  const role = profile?.role;

  const active =
    profile?.active === true;

  useEffect(() => {
    if (
      !SYNC_ENABLED ||
      loading ||
      !isOnline ||
      !uid ||
      !restaurantId ||
      !active ||
      !["admin", "cashier"].includes(role)
    ) {
      return;
    }

    let cancelled = false;

    /* =====================================
       SYNCHRONIZE PENDING ORDERS
    ===================================== */

    async function synchronize() {
      if (
        cancelled ||
        syncingRef.current ||
        !navigator.onLine
      ) {
        return;
      }

      syncingRef.current = true;

      try {
        const syncService = await import(
          "../../services/syncService"
        );

        if (cancelled) return;

        if (
          typeof syncService.syncPendingOrders
            !== "function"
        ) {
          console.warn(
            "The Firebase-only synchronization service is not available."
          );

          return;
        }

        await syncService.syncPendingOrders({
          restaurantId,
          userId: uid,
        });

      } catch (error) {
        console.error(
          "Offline synchronization error:",
          error.code,
          error.message
        );

      } finally {
        syncingRef.current = false;
      }
    }

    /* =====================================
       SYNCHRONIZE ON CONNECTION RESTORE
    ===================================== */

    function handleOnline() {
      synchronize();
    }

    /* =====================================
       SYNCHRONIZE WHEN ORDER IS QUEUED
    ===================================== */

    function handleOrderQueued() {
      synchronize();
    }

    window.addEventListener(
      "online",
      handleOnline
    );

    window.addEventListener(
      "neez-order-queued",
      handleOrderQueued
    );

    /* =====================================
       AUTOMATIC SYNCHRONIZATION
    ===================================== */

    const interval = window.setInterval(
      synchronize,
      SYNC_INTERVAL
    );

    synchronize();

    /* =====================================
       CLEANUP
    ===================================== */

    return () => {
      cancelled = true;

      window.clearInterval(interval);

      window.removeEventListener(
        "online",
        handleOnline
      );

      window.removeEventListener(
        "neez-order-queued",
        handleOrderQueued
      );
    };

  }, [
    uid,
    restaurantId,
    role,
    active,
    loading,
    isOnline,
  ]);

  return children;
}
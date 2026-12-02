import {
  useEffect,
  useState,
  useRef,
} from "react";

import {
  ChefHat,
  Clock3,
  Flame,
  CheckCircle2,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  WifiOff,
  LoaderCircle,
  AlertCircle,
  Search,
} from "lucide-react";

import toast from "react-hot-toast";

import {
  useAuth,
} from "../../context/useAuth";

import useNetwork from
  "../../hooks/useNetwork";

import useKitchenOrders from
  "../../hooks/useKitchenOrders";

import useKitchenSound from
  "../../hooks/useKitchenSound";

import {
  updateKitchenStatus,
} from "../../services/kitchenService";

import KitchenColumn from
  "../../components/kitchen/KitchenColumn";

import "../../styles/management.css";
import "../../styles/kitchen.css";

export default function Kitchen() {
  const { profile, user } = useAuth();
  return (
    <KitchenBoard
      key={JSON.stringify([user.uid, profile.restaurantId])}
      restaurantId={profile.restaurantId}
      staffName={profile.name || profile.username}
    />
  );
}

function KitchenBoard({ restaurantId, staffName }) {
  const isOnline = useNetwork();

  const screenRef = useRef(null);

  const busyIds = useRef(new Set());

  const {
    orders,
    loading,
    error,
    fromCache,
  } = useKitchenOrders(
    restaurantId
  );

  const {
    enabled: soundEnabled,
    toggleSound,
  } = useKitchenSound(orders, loading, fromCache);

  const [now, setNow] =
    useState(() => Date.now());

  const [search, setSearch] =
    useState("");

  const [orderType, setOrderType] =
    useState("all");

  const [updatingIds, setUpdatingIds] =
    useState([]);

  const [fullscreen, setFullscreen] =
    useState(false);

  useEffect(() => {
    const timer = setInterval(() => {
      setNow(Date.now());
    }, 1000);

    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    function handleFullscreenChange() {
      setFullscreen(
        document.fullscreenElement ===
          screenRef.current
      );
    }

    document.addEventListener(
      "fullscreenchange",
      handleFullscreenChange
    );

    return () => {
      document.removeEventListener(
        "fullscreenchange",
        handleFullscreenChange
      );
    };
  }, []);

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();

      } else if (
        screenRef.current?.requestFullscreen
      ) {
        await screenRef.current
          .requestFullscreen();

      } else {
        toast.error(
          "Fullscreen is not supported."
        );
      }

    } catch {
      toast.error(
        "Unable to change fullscreen mode."
      );
    }
  }

  async function handleSound() {
    try {
      const enabled =
        await toggleSound();

      toast.success(
        enabled
          ? "Sound notifications enabled."
          : "Sound notifications disabled."
      );

    } catch (err) {
      toast.error(err.message);
    }
  }

  async function handleUpdate(
    orderId,
    status
  ) {
    if (
      !isOnline || fromCache ||
      busyIds.current.has(orderId)
    ) {
      return;
    }

    busyIds.current.add(orderId);

    setUpdatingIds(
      Array.from(busyIds.current)
    );

    try {
      await updateKitchenStatus(
        orderId,
        status
      );

      toast.success(
        status === "preparing"
          ? "Order preparation started."
          : "Order is ready to serve."
      );

    } catch (err) {
      console.error(
        "Kitchen status update failed:",
        err.code,
        err.message
      );

      toast.error(
        err.message ||
        "Unable to update order."
      );

    } finally {
      busyIds.current.delete(orderId);

      setUpdatingIds(
        Array.from(busyIds.current)
      );
    }
  }

  const pendingOrders =
    orders.filter(
      (order) =>
        order.status === "pending"
    );

  const preparingOrders =
    orders.filter(
      (order) =>
        order.status === "preparing"
    );

  const readyOrders =
    orders.filter(
      (order) =>
        order.status === "ready"
    );

  const filteredOrders = orders.filter(
    (order) => {
      const value =
        search.trim().toLowerCase();

      const matchesSearch =
        (order.tableName || "")
          .toLowerCase()
          .includes(value) ||

        (order.orderNumber || "")
          .toLowerCase()
          .includes(value) ||

        order.items?.some(
          (item) =>
            item.productName
              .toLowerCase()
              .includes(value)
        );

      const matchesType =
        orderType === "all" ||
        order.orderType === orderType;

      return matchesSearch && matchesType;
    }
  );

  const stats = [
    {
      title: "Pending orders",
      value: pendingOrders.length,
      icon: Clock3,
      type: "pending",
    },
    {
      title: "Preparing",
      value: preparingOrders.length,
      icon: Flame,
      type: "preparing",
    },
    {
      title: "Ready to serve",
      value: readyOrders.length,
      icon: CheckCircle2,
      type: "ready",
    },
  ];

  return (
    <section
      ref={screenRef}
      className={`kds-page ${
        fullscreen
          ? "kds-fullscreen"
          : ""
      }`}
    >

      <div className="kds-page-header">

        <div className="kds-heading">

          <div className="kds-heading-icon">
            <ChefHat size={29} />
          </div>

          <div>
            <span className="page-eyebrow">
              KITCHEN WORKSPACE
            </span>

            <h1>Kitchen display</h1>

            <p>
              Monitor and prepare
              restaurant orders.
            </p>
          </div>

        </div>

        <div className="kds-header-actions">

          <button
            type="button"
            className={`management-secondary ${
              soundEnabled
                ? "kds-sound-enabled"
                : ""
            }`}
            onClick={handleSound}
            aria-pressed={soundEnabled}
          >
            {soundEnabled ? (
              <Volume2 size={19} />
            ) : (
              <VolumeX size={19} />
            )}

            {soundEnabled
              ? "Sound enabled"
              : "Enable sound"}
          </button>

          <button
            type="button"
            className="management-secondary"
            onClick={toggleFullscreen}
          >
            {fullscreen ? (
              <Minimize size={18} />
            ) : (
              <Maximize size={18} />
            )}

            {fullscreen
              ? "Exit fullscreen"
              : "Fullscreen"}
          </button>

        </div>

      </div>

      {!isOnline && (
        <div className="kds-notice warning">
          <WifiOff size={19} />

          Offline mode. Showing previously
          loaded orders. Status updates require
          an internet connection.
        </div>
      )}

      {fromCache && isOnline && (
        <div className="kds-notice">
          <AlertCircle size={19} />

          Waiting for live Firebase updates.
        </div>
      )}

      {error && (
        <div className="management-error">
          Unable to load kitchen orders: {error}
        </div>
      )}

      <div className="kds-stats">

        {stats.map((stat) => (
          <article
            key={stat.title}
            className={`kds-stat ${stat.type}`}
          >

            <div className="kds-stat-icon">
              <stat.icon size={25} />
            </div>

            <div>
              <span>{stat.title}</span>

              <h2>
                {loading || error
                  ? "—"
                  : stat.value}
              </h2>
            </div>

          </article>
        ))}

      </div>

      <div className="kds-toolbar">

        <div className="management-search">
          <Search size={19} />

          <input
            aria-label="Search kitchen orders"
            placeholder="Search table, order or food..."
            value={search}
            onChange={(event) =>
              setSearch(event.target.value)
            }
          />
        </div>

        <select
          aria-label="Filter by order type"
          value={orderType}
          onChange={(event) =>
            setOrderType(
              event.target.value
            )
          }
        >
          <option value="all">
            All order types
          </option>

          <option value="dine_in">
            Dine in
          </option>

          <option value="takeaway">
            Takeaway
          </option>
        </select>

      </div>

      {loading ? (
        <div className="module-empty">
          <LoaderCircle
            size={37}
            className="auth-spinner"
          />

          <p>Loading kitchen orders...</p>
        </div>
      ) : !error && (
        <div className="kds-board">

          {[
            "pending",
            "preparing",
            "ready",
          ].map((status) => (
            <KitchenColumn
              key={status}
              status={status}
              orders={filteredOrders.filter(
                (order) =>
                  order.status === status
              )}
              now={now}
              isOnline={
                isOnline && !fromCache
              }
              updatingIds={updatingIds}
              onUpdate={handleUpdate}
            />
          ))}

        </div>
      )}

      <div className="kds-bottom">

        <span>
          Kitchen staff: {staffName}
        </span>

        <span>
          {new Date(now).toLocaleTimeString(
            "en-GB",
            {
              timeZone: "Asia/Colombo",
            }
          )}
        </span>

      </div>

    </section>
  );
}

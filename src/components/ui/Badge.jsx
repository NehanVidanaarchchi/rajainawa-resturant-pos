const variants = {
  available: "success",
  occupied: "warning",
  pending: "warning",
  preparing: "info",
  ready: "success",
  served: "neutral",
  completed: "success",
  paid: "success",
  unpaid: "warning",
  active: "success",
  inactive: "neutral",
  cancelled: "danger",
  low: "warning",
  out: "danger",
};

export default function Badge({
  children,
  status,
  variant,
  dot = true,
}) {
  const style =
    variant ||
    variants[status] ||
    "neutral";

  return (
    <span className={`ui-badge ui-badge-${style}`}>

      {dot && (
        <span className="ui-badge-dot" />
      )}

      {children || status}

    </span>
  );
}

import { LoaderCircle } from "lucide-react";

export default function Button({
  children,
  variant = "primary",
  size = "md",
  icon: Icon,
  loading = false,
  disabled = false,
  fullWidth = false,
  className = "",
  type = "button",
  ...props
}) {
  return (
    <button
      {...props}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading}
      className={[
        "ui-button",
        `ui-button-${variant}`,
        `ui-button-${size}`,
        fullWidth ? "ui-button-full" : "",
        className,
      ].filter(Boolean).join(" ")}
    >
      {loading ? (
        <LoaderCircle
          size={18}
          className="ui-spin"
        />
      ) : Icon ? (
        <Icon size={18} />
      ) : null}

      {children}
    </button>
  );
}

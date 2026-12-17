export default function IconButton({
  icon: Icon,
  label,
  className = "",
  disabled = false,
  ...props
}) {
  return (
    <button
      {...props}
      type="button"
      className={`ui-icon-button ${className}`}
      aria-label={label}
      title={label}
      disabled={disabled}
    >
      <Icon
        size={20}
        aria-hidden="true"
        focusable="false"
      />
    </button>
  );
}

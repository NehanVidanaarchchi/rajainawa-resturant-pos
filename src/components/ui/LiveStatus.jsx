export default function LiveStatus({
  message,
  urgent = false,
}) {
  return (
    <div
      className="sr-only"
      role={urgent ? "alert" : "status"}
      aria-atomic="true"
    >
      {message}
    </div>
  );
}

import { LoaderCircle } from "lucide-react";

export default function LoadingSpinner({
  message = "Loading...",
  size = 30,
}) {
  return (
    <div
      className="ui-loading"
      role="status"
    >

      <LoaderCircle
        size={size}
        className="ui-spin"
      />

      <span>{message}</span>

    </div>
  );
}

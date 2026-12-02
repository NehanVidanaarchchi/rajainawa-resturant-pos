export function toMilliseconds(value) {
  if (value == null) return null;

  if (typeof value.toMillis === "function") {
    const time = value.toMillis();
    return Number.isFinite(time) ? time : null;
  }

  const result = new Date(value).getTime();

  return Number.isFinite(result)
    ? result
    : null;
}

export function elapsedSeconds(
  start,
  end = Date.now()
) {
  const startTime = toMilliseconds(start);

  const endTime = toMilliseconds(end);

  if (
    startTime === null ||
    endTime === null
  ) {
    return 0;
  }

  return Math.max(
    0,
    Math.floor(
      (endTime - startTime) / 1000
    )
  );
}

export function formatElapsed(seconds) {
  const hours = Math.floor(
    seconds / 3600
  );

  const minutes = Math.floor(
    (seconds % 3600) / 60
  );

  const remainingSeconds =
    seconds % 60;

  if (hours > 0) {
    return [
      hours,
      minutes,
      remainingSeconds,
    ]
      .map((value) =>
        String(value).padStart(2, "0")
      )
      .join(":");
  }

  return [
    minutes,
    remainingSeconds,
  ]
    .map((value) =>
      String(value).padStart(2, "0")
    )
    .join(":");
}

export function formatOrderTime(timestamp) {
  const time = toMilliseconds(timestamp);

  if (time === null) return "—";

  return new Date(time).toLocaleTimeString(
    "en-GB",
    {
      timeZone: "Asia/Colombo",
      hour: "2-digit",
      minute: "2-digit",
    }
  );
}

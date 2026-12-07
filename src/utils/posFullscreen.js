let pendingRequest;
let requestedByPOS = false;

export function canEnterPOSFullscreen() {
  return typeof document !== "undefined" && document.fullscreenEnabled &&
    typeof document.documentElement.requestFullscreen === "function";
}

export function enterPOSFullscreen() {
  if (!canEnterPOSFullscreen()) return Promise.resolve(false);
  if (document.fullscreenElement === document.documentElement) return Promise.resolve(true);
  if (pendingRequest) return pendingRequest;

  pendingRequest = document.documentElement.requestFullscreen()
    .then(() => {
      requestedByPOS = true;
      return true;
    })
    .catch(() => false)
    .finally(() => { pendingRequest = undefined; });
  return pendingRequest;
}

export async function leavePOSFullscreen() {
  await pendingRequest;
  if (!requestedByPOS) return;
  requestedByPOS = false;
  if (document.fullscreenElement === document.documentElement) {
    await document.exitFullscreen().catch(() => {});
  }
}

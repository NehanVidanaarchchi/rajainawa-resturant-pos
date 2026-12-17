import { doc, serverTimestamp, setDoc } from "firebase/firestore";

const dayMs = 86400000;
const offsetMs = 19800000;
const lunchMs = 41400000;

export function pricingRef(restaurant) {
  return doc(restaurant, "settings", "pricing");
}

export function pricingState(now, settings) {
  const local = now + offsetMs;
  const beforeLunch = local % dayMs < lunchMs;
  const update = settings?.updatedAt?.toMillis();
  const earlyLunch = settings?.earlyLunch === true &&
    Math.floor((update + offsetMs) / dayMs) === Math.floor(local / dayMs);
  return { beforeLunch, earlyLunch, lunch: !beforeLunch || earlyLunch };
}

export function variantPrice(variant, lunch) {
  return (lunch ? variant.lunchPrice : variant.morningPrice) ?? variant.price;
}

export function setEarlyLunch(ref, earlyLunch) {
  return setDoc(ref, { earlyLunch, updatedAt: serverTimestamp() });
}

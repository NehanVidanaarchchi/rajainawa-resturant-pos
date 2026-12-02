export function formatPhoneNumber(value) {
  const cleaned = value
    .trim()
    .replace(/[\s()-]/g, "");

  if (/^07\d{8}$/.test(cleaned)) {
    return `+94${cleaned.slice(1)}`;
  }

  if (/^7\d{8}$/.test(cleaned)) {
    return `+94${cleaned}`;
  }

  if (/^947\d{8}$/.test(cleaned)) {
    return `+${cleaned}`;
  }

  if (/^\+947\d{8}$/.test(cleaned)) {
    return cleaned;
  }

  throw new Error(
    "Please enter a valid Sri Lankan mobile number."
  );
}

export function maskPhoneNumber(phone) {
  if (!phone) return "";

  return `${phone.slice(0, 5)} **** ${phone.slice(-3)}`;
}
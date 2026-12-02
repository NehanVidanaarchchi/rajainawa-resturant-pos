export function normalizeUsername(username) {
  const value = username.trim().toLowerCase();

  if (!/^[a-z0-9._-]{3,30}$/.test(value)) {
    throw new Error(
      "Enter a valid username."
    );
  }

  return value;
}

export function usernameToEmail(username) {
  return `${normalizeUsername(username)}@neezpos.example`;
}

export function validatePIN(pin) {
  if (!/^\d{6,12}$/.test(pin)) {
    throw new Error(
      "PIN must contain 6 to 12 digits."
    );
  }

  return pin;
}

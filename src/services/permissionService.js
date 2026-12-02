import {
  doc,
  getDocFromServer,
} from "firebase/firestore";

import {
  auth,
  db,
} from "../config/firebase";

export async function getCurrentStaff(
  allowedRoles = [
    "admin",
    "cashier",
    "kitchen",
  ]
) {
  const user = auth.currentUser;

  if (!user) {
    throw new Error(
      "Please sign in first."
    );
  }

  const snapshot = await getDocFromServer(
    doc(db, "users", user.uid)
  );

  if (!snapshot.exists()) {
    throw new Error(
      "Staff profile not found."
    );
  }

  const profile = snapshot.data();

  if (profile.active !== true) {
    throw new Error(
      "Your staff account is disabled."
    );
  }

  if (!allowedRoles.includes(profile.role)) {
    throw new Error(
      "You do not have permission."
    );
  }

  if (
    typeof profile.restaurantId !== "string" ||
    !profile.restaurantId
  ) {
    throw new Error(
      "Restaurant ID is missing."
    );
  }

  if (
    user.email !==
    `${profile.username}@neezpos.example`
  ) {
    throw new Error(
      "Invalid staff authentication."
    );
  }

  return {
    ...profile,
    uid: user.uid,
    isSuperAdmin:
      profile.isSuperAdmin === true,
  };
}

export async function requireAdmin() {
  return getCurrentStaff(["admin"]);
}

export async function requireSuperAdmin() {
  const profile = await requireAdmin();

  if (!profile.isSuperAdmin) {
    throw new Error(
      "Super Admin permission required."
    );
  }

  return profile;
}

export async function requireCashier() {
  return getCurrentStaff([
    "admin",
    "cashier",
  ]);
}

export async function requireKitchen() {
  return getCurrentStaff([
    "admin",
    "kitchen",
  ]);
}
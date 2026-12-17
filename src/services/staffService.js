import {
  initializeApp,
  deleteApp,
} from "firebase/app";

import {
  initializeAuth,
  connectAuthEmulator,
  inMemoryPersistence,
  createUserWithEmailAndPassword,
  signOut,
} from "firebase/auth";

import {
  collection,
  doc,
  query,
  where,
  getDocsFromServer,
  getDocFromServer,
  setDoc,
  runTransaction,
  serverTimestamp,
} from "firebase/firestore";

import {
  db,
  firebaseConfig,
  useEmulators,
} from "../config/firebase";

import {
  requireAdmin,
} from "./permissionService";

/* =========================================
   CONFIGURATION
========================================= */

const EMAIL_DOMAIN = "neezpos.example";

const STAFF_ROLES = [
  "admin",
  "cashier",
  "kitchen",
];

/* =========================================
   VALIDATE STAFF DETAILS
========================================= */

function validateUsername(value) {
  const username = String(value || "")
    .trim()
    .toLowerCase();

  if (!/^[a-z0-9._-]{3,30}$/.test(username)) {
    throw new Error(
      "Username must contain 3-30 valid characters."
    );
  }

  return username;
}

function validatePIN(value) {
  if (
    typeof value !== "string" ||
    !/^\d{6,12}$/.test(value)
  ) {
    throw new Error(
      "PIN must contain 6-12 digits."
    );
  }

  return value;
}

function validateDetails(data) {
  const name = String(
    data.name || ""
  ).trim();

  const phone = String(
    data.phone || ""
  ).trim();

  if (!name || name.length > 100) {
    throw new Error(
      "Enter a valid staff name."
    );
  }

  if (phone.length > 30) {
    throw new Error(
      "Invalid contact number."
    );
  }

  return {
    name,
    phone,
  };
}

function validateRole(manager, role) {
  if (!STAFF_ROLES.includes(role)) {
    throw new Error(
      "Invalid staff role."
    );
  }

  if (
    role === "admin" &&
    manager.isSuperAdmin !== true
  ) {
    throw new Error(
      "Only Super Admin can manage administrator accounts."
    );
  }
}

function validateTarget(
  manager,
  employee,
  uid
) {
  if (uid === manager.uid) {
    throw new Error(
      "You cannot modify your own account here."
    );
  }

  if (
    employee.restaurantId !==
    manager.restaurantId
  ) {
    throw new Error(
      "Employee belongs to another restaurant."
    );
  }

  if (employee.isSuperAdmin === true) {
    throw new Error(
      "Super Admin account is protected."
    );
  }

  validateRole(
    manager,
    employee.role
  );
}

function mapStaff(snapshot) {
  const data = snapshot.data();

  return {
    id: snapshot.id,
    uid: snapshot.id,

    name: data.name || "",
    username: data.username || "",
    phone: data.phone || "",

    role: data.role,

    restaurantId:
      data.restaurantId,

    active:
      data.active === true,

    isSuperAdmin:
      data.isSuperAdmin === true,
  };
}

/* =========================================
   GET STAFF
========================================= */

export async function getStaff() {
  const manager = await requireAdmin();

  const usersRef = collection(
    db,
    "users"
  );

  const staff = [];

  if (manager.isSuperAdmin) {
    const staffQuery = query(
      usersRef,
      where(
        "restaurantId",
        "==",
        manager.restaurantId
      )
    );

    const snapshot =
      await getDocsFromServer(
        staffQuery
      );

    staff.push(
      ...snapshot.docs.map(mapStaff)
    );

  } else {
    const snapshots = await Promise.all(
      ["cashier", "kitchen"].map(
        (role) =>
          getDocsFromServer(
            query(
              usersRef,
              where(
                "restaurantId",
                "==",
                manager.restaurantId
              ),
              where(
                "role",
                "==",
                role
              )
            )
          )
      )
    );

    for (const snapshot of snapshots) {
      staff.push(
        ...snapshot.docs.map(mapStaff)
      );
    }

    const ownProfile =
      await getDocFromServer(
        doc(
          db,
          "users",
          manager.uid
        )
      );

    if (ownProfile.exists()) {
      staff.push(
        mapStaff(ownProfile)
      );
    }
  }

  return staff.sort((a, b) => {
    if (
      a.isSuperAdmin !==
      b.isSuperAdmin
    ) {
      return a.isSuperAdmin ? -1 : 1;
    }

    return a.name.localeCompare(
      b.name
    );
  });
}

/* =========================================
   CREATE ADMIN / CASHIER / KITCHEN
========================================= */

export async function createStaff(data) {
  const manager = await requireAdmin();

  const { name, phone } =
    validateDetails(data);

  const username =
    validateUsername(data.username);

  const pin =
    validatePIN(data.pin);

  const role = data.role;

  validateRole(manager, role);

  const email =
    `${username}@${EMAIL_DOMAIN}`;

  const secondaryApp = initializeApp(
    firebaseConfig,
    `staff-${crypto.randomUUID()}`
  );

  let secondaryAuth;
  let createdUid = null;

  try {
    secondaryAuth = initializeAuth(
      secondaryApp,
      {
        persistence:
          inMemoryPersistence,
      }
    );
    if (useEmulators) connectAuthEmulator(secondaryAuth, "http://127.0.0.1:9099");

    const credential =
      await createUserWithEmailAndPassword(
        secondaryAuth,
        email,
        pin
      );

    createdUid =
      credential.user.uid;

    const employeeRef = doc(
      db,
      "users",
      createdUid
    );

    // No pre-read of nonexistent profile.
    // Firestore rules protect account creation.

    await setDoc(employeeRef, {
      uid: createdUid,

      name,
      username,
      phone,
      role,

      restaurantId:
        manager.restaurantId,

      active: true,

      isSuperAdmin: false,

      createdBy:
        manager.uid,

      createdAt:
        serverTimestamp(),

      updatedAt:
        serverTimestamp(),
    });

    return {
      success: true,

      uid: createdUid,

      name,
      username,
      role,

      message:
        "Staff account created successfully.",
    };

  } catch (error) {
    console.error(
      "CREATE STAFF ERROR:",
      error.code,
      error.message
    );

    if (
      error.code ===
      "auth/email-already-in-use"
    ) {
      throw new Error(
        "This username is already registered."
      );
    }

    if (
      error.code ===
      "auth/weak-password"
    ) {
      throw new Error(
        "The PIN does not meet the Firebase password policy."
      );
    }

    if (createdUid) {
      throw new Error(
        "Authentication account created, " +
        "but staff profile creation could not be confirmed. " +
        "Check Firebase before retrying. UID: " +
        createdUid
      );
    }

    throw error;

  } finally {
    if (secondaryAuth) {
      await signOut(
        secondaryAuth
      ).catch(() => {});
    }

    await deleteApp(
      secondaryApp
    ).catch(() => {});
  }
}

/* =========================================
   EDIT STAFF DETAILS
========================================= */

export async function updateStaff(data) {
  const manager = await requireAdmin();

  const uid =
    data.uid ||
    data.userId ||
    data.staffId;

  if (
    typeof uid !== "string" ||
    !uid ||
    uid.includes("/")
  ) {
    throw new Error(
      "Invalid staff account ID."
    );
  }

  const { name, phone } =
    validateDetails(data);

  const employeeRef = doc(
    db,
    "users",
    uid
  );

  return runTransaction(
    db,
    async (transaction) => {
      const snapshot =
        await transaction.get(
          employeeRef
        );

      if (!snapshot.exists()) {
        throw new Error(
          "Staff account not found."
        );
      }

      validateTarget(
        manager,
        snapshot.data(),
        uid
      );

      transaction.update(
        employeeRef,
        {
          name,
          phone,

          updatedBy:
            manager.uid,

          updatedAt:
            serverTimestamp(),
        }
      );

      return {
        success: true,
      };
    }
  );
}

/* =========================================
   ENABLE / DISABLE STAFF
========================================= */

export async function setStaffStatus(
  uid,
  active
) {
  const manager = await requireAdmin();

  if (
    typeof uid !== "string" ||
    !uid ||
    uid.includes("/") ||
    typeof active !== "boolean"
  ) {
    throw new Error(
      "Invalid account status."
    );
  }

  const employeeRef = doc(
    db,
    "users",
    uid
  );

  return runTransaction(
    db,
    async (transaction) => {
      const snapshot =
        await transaction.get(
          employeeRef
        );

      if (!snapshot.exists()) {
        throw new Error(
          "Staff account not found."
        );
      }

      validateTarget(
        manager,
        snapshot.data(),
        uid
      );

      transaction.update(
        employeeRef,
        {
          active,

          updatedBy:
            manager.uid,

          updatedAt:
            serverTimestamp(),
        }
      );

      return {
        success: true,
        active,
      };
    }
  );
}

/* =========================================
   LEGACY COMPATIBILITY
========================================= */

export async function resetStaffPin() {
  throw new Error(
    "Administrative PIN resets are not available " +
    "in the Firebase-only version."
  );
}

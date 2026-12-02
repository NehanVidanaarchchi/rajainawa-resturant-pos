import {
  useEffect,
  useState,
} from "react";

import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
} from "firebase/auth";

import {
  doc,
  onSnapshot,
  getDocFromServer,
} from "firebase/firestore";

import { auth, db } from "../config/firebase";

import { AuthContext } from "./authStore";
import { useAuth } from "./useAuth";

/* ======================================
   ALLOWED STAFF ROLES
====================================== */

const ALLOWED_ROLES = [
  "admin",
  "cashier",
  "kitchen",
];

/* ======================================
   VALIDATE PROFILE
====================================== */

function validateProfile(firebaseUser, data) {
  if (data.active !== true) {
    throw new Error(
      "Your staff account is disabled."
    );
  }

  if (!ALLOWED_ROLES.includes(data.role)) {
    throw new Error("Invalid staff role.");
  }

  if (
    typeof data.restaurantId !== "string" ||
    !data.restaurantId
  ) {
    throw new Error("Restaurant ID is missing.");
  }

  const expectedEmail =
    `${data.username}@neezpos.example`;

  if (firebaseUser.email !== expectedEmail) {
    throw new Error("Invalid staff account.");
  }

  return {
    ...data,

    id: firebaseUser.uid,

    uid: firebaseUser.uid,

    isSuperAdmin:
      data.role === "admin" &&
      data.isSuperAdmin === true,
  };
}

/* ======================================
   AUTH PROVIDER
====================================== */

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);

  const [profile, setProfile] = useState(null);

  const [loading, setLoading] = useState(true);

  const [error, setError] = useState("");

  const [fromCache, setFromCache] =
    useState(false);

  /* ======================================
     AUTHENTICATION LISTENER
  ====================================== */

  useEffect(() => {
    let unsubscribeProfile = null;
    let sessionVersion = 0;

    const unsubscribeAuth = onAuthStateChanged(
      auth,

      (firebaseUser) => {
        sessionVersion++;

        const currentVersion = sessionVersion;

        if (unsubscribeProfile) {
          unsubscribeProfile();
          unsubscribeProfile = null;
        }

        setUser(firebaseUser);
        setProfile(null);
        setError("");
        setFromCache(false);

        if (!firebaseUser) {
          setLoading(false);
          return;
        }

        setLoading(true);

        const profileRef = doc(
          db,
          "users",
          firebaseUser.uid
        );

        unsubscribeProfile = onSnapshot(
          profileRef,

          {
            includeMetadataChanges: true,
          },

          (snapshot) => {
            if (
              currentVersion !== sessionVersion
            ) {
              return;
            }

            setFromCache(
              snapshot.metadata.fromCache
            );

            if (!snapshot.exists()) {
              setProfile(null);

              setError(
                snapshot.metadata.fromCache
                  ? "Staff profile unavailable offline."
                  : "Staff account has not been registered."
              );

              setLoading(false);
              return;
            }

            try {
              const validProfile =
                validateProfile(
                  firebaseUser,
                  snapshot.data()
                );

              setProfile(validProfile);
              setError("");

            } catch (profileError) {
              setProfile(null);

              setError(
                profileError.message
              );
            }

            setLoading(false);
          },

          (profileError) => {
            if (
              currentVersion !== sessionVersion
            ) {
              return;
            }

            console.error(
              "PROFILE ERROR:",
              profileError.code,
              profileError.message
            );

            setProfile(null);

            setError(
              profileError.message ||
              "Unable to load staff profile."
            );

            setLoading(false);
          }
        );
      },

      (authError) => {
        console.error(
          "AUTH ERROR:",
          authError
        );

        setUser(null);
        setProfile(null);

        setError(
          authError.message ||
          "Authentication failed."
        );

        setLoading(false);
      }
    );

    return () => {
      sessionVersion++;

      unsubscribeAuth();

      if (unsubscribeProfile) {
        unsubscribeProfile();
      }
    };
  }, []);

  /* ======================================
     LOGIN
  ====================================== */

  async function login(username, pin) {
    const normalizedUsername = String(
      username || ""
    )
      .trim()
      .toLowerCase();

    const normalizedPin = String(
      pin || ""
    );

    if (
      !/^[a-z0-9._-]{3,30}$/.test(
        normalizedUsername
      )
    ) {
      throw new Error(
        "Enter a valid username."
      );
    }

    if (
      !/^\d{6,12}$/.test(normalizedPin)
    ) {
      throw new Error(
        "PIN must contain 6-12 digits."
      );
    }

    const email =
      `${normalizedUsername}@neezpos.example`;

    let signedInUser = null;

    setError("");

    try {
      const credential =
        await signInWithEmailAndPassword(
          auth,
          email,
          normalizedPin
        );

      signedInUser = credential.user;

      const snapshot =
        await getDocFromServer(
          doc(
            db,
            "users",
            credential.user.uid
          )
        );

      if (!snapshot.exists()) {
        throw new Error(
          "Staff account has not been registered."
        );
      }

      const validProfile =
        validateProfile(
          credential.user,
          snapshot.data()
        );

      return validProfile;

    } catch (loginError) {
      if (
        signedInUser &&
        auth.currentUser?.uid ===
          signedInUser.uid
      ) {
        await signOut(auth).catch(() => {});
      }

      console.error(
        "LOGIN ERROR:",
        loginError.code,
        loginError.message
      );

      if (
        [
          "auth/invalid-credential",
          "auth/wrong-password",
          "auth/user-not-found",
          "auth/invalid-email",
        ].includes(loginError.code)
      ) {
        throw new Error(
          "Incorrect username or PIN."
        );
      }

      if (
        loginError.code ===
        "auth/too-many-requests"
      ) {
        throw new Error(
          "Too many login attempts. Try again later."
        );
      }

      throw loginError;
    }
  }

  /* ======================================
     LOGOUT
  ====================================== */

  async function logout() {
    await signOut(auth);

    setUser(null);
    setProfile(null);
    setError("");
    setFromCache(false);
  }

  /* ======================================
     ROLE PERMISSIONS
  ====================================== */

  const isAdmin =
    profile?.role === "admin";

  const isSuperAdmin =
    isAdmin &&
    profile?.isSuperAdmin === true;

  const isCashier =
    profile?.role === "cashier";

  const isKitchen =
    profile?.role === "kitchen";

  /* ======================================
     CONTEXT VALUES
  ====================================== */

  const value = {
    user,

    currentUser: user,

    profile,

    loading,

    authLoading: loading,

    error,

    authError: error,

    fromCache,

    login,

    logout,

    isAuthenticated:
      Boolean(user && profile),

    isAdmin,

    isSuperAdmin,

    isCashier,

    isKitchen,

    role:
      profile?.role || null,

    restaurantId:
      profile?.restaurantId || null,
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

/* ======================================
   COMPATIBILITY EXPORTS
====================================== */

export { AuthContext, useAuth };

export default AuthProvider;
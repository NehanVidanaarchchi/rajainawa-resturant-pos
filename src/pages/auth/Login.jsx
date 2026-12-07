import { useEffect, useState, useRef } from "react";

import { useNavigate } from "react-router-dom";

import {
  UtensilsCrossed,
  UserRound,
  ArrowLeft,
  ArrowRight,
  LockKeyhole,
  Eye,
  EyeOff,
  LoaderCircle,
  WifiOff,
} from "lucide-react";

import toast from "react-hot-toast";

import { useAuth } from "../../context/useAuth";

import useNetwork from "../../hooks/useNetwork";
import { enterPOSFullscreen, leavePOSFullscreen } from "../../utils/posFullscreen";

import "../../styles/login.css";

/* =====================================
   ROLE REDIRECTION
===================================== */

function getRedirectPath(role) {
  switch (role) {
    case "admin":
      return "/admin";

    case "cashier":
      return "/pos";

    case "kitchen":
      return "/kitchen";

    default:
      return "/login";
  }
}

/* =====================================
   LOGIN COMPONENT
===================================== */

export default function Login() {
  const navigate = useNavigate();

  const {
    login,
    logout,
    profile,
    loading,
    error: authError,
  } = useAuth();

  const isOnline = useNetwork();

  const [step, setStep] = useState("username");

  const [username, setUsername] = useState("");

  const [pin, setPin] = useState("");

  const [showPin, setShowPin] = useState(false);

  const [submitting, setSubmitting] = useState(false);

  const [error, setError] = useState("");

  const busyRef = useRef(false);

  const usernameRef = useRef(null);

  /* =====================================
     REDIRECT AUTHENTICATED STAFF
  ===================================== */

  useEffect(() => {
    if (!loading && profile) {
      navigate(
        getRedirectPath(profile.role),
        { replace: true }
      );
    }
  }, [profile, loading, navigate]);

  /* =====================================
     AUTO FOCUS USERNAME
  ===================================== */

  useEffect(() => {
    if (step === "username") {
      usernameRef.current?.focus();
    }
  }, [step]);

  /* =====================================
     USERNAME VALIDATION
  ===================================== */

  function handleContinue(event) {
    event.preventDefault();

    const normalizedUsername = username
      .trim()
      .toLowerCase();

    setError("");

    if (
      !/^[a-z0-9._-]{3,30}$/.test(
        normalizedUsername
      )
    ) {
      setError(
        "Enter a valid username containing 3–30 characters."
      );

      return;
    }

    if (!isOnline) {
      setError(
        "Internet connection required to sign in."
      );

      return;
    }

    setUsername(normalizedUsername);

    setPin("");

    setShowPin(false);

    setStep("pin");
  }

  /* =====================================
     RETURN TO USERNAME
  ===================================== */

  function handleBack() {
    if (submitting) return;

    setStep("username");

    setPin("");

    setShowPin(false);

    setError("");
  }

  /* =====================================
     LOGIN SUBMISSION
  ===================================== */

  async function handleLogin(event) {
    event?.preventDefault();

    if (busyRef.current) return;

    if (!isOnline) {
      setError(
        "Connect to the internet to sign in."
      );

      return;
    }

    if (!/^\d{6,12}$/.test(pin)) {
      setError(
        "Enter your 6–12 digit PIN."
      );

      return;
    }

    busyRef.current = true;

    setSubmitting(true);

    setError("");

    // Fullscreen requires the sign-in click or keyboard action before authentication waits.
    enterPOSFullscreen();

    try {
      const staffProfile = await login(
        username,
        pin
      );

      if (
        !staffProfile ||
        !["admin", "cashier", "kitchen"]
          .includes(staffProfile.role)
      ) {
        await logout();

        throw new Error(
          "Unable to verify staff permissions."
        );
      }

      setPin("");

      toast.success(
        `Welcome, ${staffProfile.name || username}`
      );

      // Redirection is handled by the profile
      // listener after AuthContext is updated.

    } catch (loginError) {
      await leavePOSFullscreen();
      console.error(
        "LOGIN FAILED:",
        loginError.code,
        loginError.message
      );

      setError(
        loginError.message ||
        "Unable to sign in. Please try again."
      );

      setPin("");

    } finally {
      busyRef.current = false;

      setSubmitting(false);
    }
  }

  /* =====================================
     LOADING SCREEN
  ===================================== */

  if (loading && !submitting) {
    return (
      <main className="login-page">

        <div className="login-loading">

          <LoaderCircle
            size={40}
            className="login-spinner"
          />

          <h2>Rajainawa POS</h2>

          <p>Checking authentication...</p>

        </div>

      </main>
    );
  }

  /* =====================================
     LOGIN INTERFACE
  ===================================== */

  return (
    <main className="login-page">

      <section className="login-card">

        {/* RESTAURANT BRANDING */}

        <div className="login-brand">

          <div className="login-logo">

            <UtensilsCrossed size={34} />

          </div>

          <h1>Rajainawa</h1>

          <span>RESTAURANT POS</span>

        </div>

        {/* CONNECTION STATUS */}

        {!isOnline && (
          <div className="login-offline">

            <WifiOff size={18} />

            <span>
              You are offline.
              Connect to the internet to sign in.
            </span>

          </div>
        )}

        {/* ERROR MESSAGE */}

        {(error || authError) && (
          <div
            className="login-error"
            role="alert"
          >
            {error || authError}
          </div>
        )}

        {/* USERNAME STEP */}

        {step === "username" && (
          <form
            className="login-form"
            onSubmit={handleContinue}
          >

            <div className="login-heading">

              <h2>Welcome back</h2>

              <p>
                Enter your staff username to continue.
              </p>

            </div>

            <label className="login-field">

              <span>Username</span>

              <div className="login-input">

                <UserRound size={20} />

                <input
                  ref={usernameRef}
                  type="text"
                  value={username}
                  placeholder="Enter your username"
                  autoComplete="username"
                  maxLength={30}
                  required
                  onChange={(event) => {
                    setError("");

                    setUsername(
                      event.target.value
                        .toLowerCase()
                        .replace(
                          /[^a-z0-9._-]/g,
                          ""
                        )
                    );
                  }}
                />

              </div>

            </label>

            <button
              type="submit"
              className="login-primary"
              disabled={
                !isOnline ||
                username.trim().length < 3
              }
            >
              Continue

              <ArrowRight size={20} />

            </button>

          </form>
        )}

        {/* PIN STEP */}

        {step === "pin" && (
          <form
            className="login-form"
            onSubmit={handleLogin}
          >

            <button
              type="button"
              className="login-back"
              disabled={submitting}
              onClick={handleBack}
            >
              <ArrowLeft size={18} />

              Change username

            </button>

            <div className="login-heading">

              <h2>Enter your PIN</h2>

              <p>
                Signing in as{" "}

                <strong>{username}</strong>
              </p>

            </div>

            {/* PIN INPUT */}

            <label className="login-field">

              <span>Login PIN</span>

              <div className="login-input login-pin-input">

                <LockKeyhole size={20} />

                <input
                  type={showPin ? "text" : "password"}
                  inputMode="numeric"
                  autoFocus
                  autoComplete="current-password"
                  placeholder="Enter PIN"
                  aria-label="Login PIN"
                  value={pin}
                  maxLength={12}
                  disabled={submitting}
                  onChange={(event) => {
                    setError("");

                    setPin(
                      event.target.value
                        .replace(/\D/g, "")
                        .slice(0, 12)
                    );
                  }}
                />

                <button
                  type="button"
                  className="login-eye"
                  aria-label={
                    showPin
                      ? "Hide PIN"
                      : "Show PIN"
                  }
                  onClick={() =>
                    setShowPin(!showPin)
                  }
                >

                  {showPin
                    ? <EyeOff size={19} />
                    : <Eye size={19} />}

                </button>

              </div>

            </label>

            {/* SIGN IN BUTTON */}

            <button
              type="submit"
              className="login-primary"
              disabled={
                submitting ||
                !isOnline ||
                pin.length < 6
              }
            >

              {submitting ? (
                <>
                  <LoaderCircle
                    size={21}
                    className="login-spinner"
                  />

                  Signing in...
                </>
              ) : (
                <>
                  Sign in

                  <ArrowRight size={20} />
                </>
              )}

            </button>

          </form>
        )}

        {/* FOOTER */}

        <div className="login-footer">

          <span>Powered by</span>

          <strong>NeeZ Innovations</strong>

          <small>
            Rajainawa POS v2.0
          </small>

        </div>

      </section>

    </main>
  );
}

import {
  useState,
  useRef,
  useEffect,
} from "react";

import {
  X,
  Wallet,
  Banknote,
  CreditCard,
  Landmark,
  ReceiptText,
  CheckCircle2,
  LoaderCircle,
  Printer,
} from "lucide-react";

import toast from "react-hot-toast";

import {
  useAuth,
} from "../../context/useAuth";

import {
  completePayment, findPayment,
} from "../../services/paymentService";

import {
  formatCurrency,
  toCents,
} from "../../utils/currency";

import ManagementDialog from "../ManagementDialog";
import ReceiptModal from "./ReceiptModal";
import { db } from "../../config/firebase";
import { withCheckoutGuard } from "../../services/offlineOrderService";
import { calculateServiceCharge, getServiceChargeSettings } from "../../services/serviceChargeService";
import "../../styles/management.css";
import "../../styles/payment.css";
import { AccessibleCheckbox, LiveStatus } from "../ui";
import { loadBankDetails } from "../../services/restaurantFinanceService";
import { publishTransfer } from "../../services/customerDisplayService";

const paymentMethods = [
  {
    id: "cash",
    label: "Cash",
    icon: Banknote,
  },
  {
    id: "card",
    label: "Bank / Card",
    icon: CreditCard,
  },
  {
    id: "transfer",
    label: "Online Transfer",
    icon: Landmark,
  },
];

export default function CheckoutModal({
  order,
  initialServiceCharge = false,
  onServiceChargeChange,
  isOnline,
  onClose,
  onSuccess,
}) {
  const { profile, user } = useAuth();

  const canDiscount =
    profile?.role === "admin";

  const [method, setMethod] =
    useState("cash");

  const [discountType, setDiscountType] =
    useState("none");

  const [discountValue, setDiscountValue] =
    useState("");

  const [received, setReceived] =
    useState("");

  const [reference, setReference] =
    useState("");

  const [processing, setProcessing] =
    useState(false);

  const [result, setResult] =
    useState(null);
  const [showReceipt, setShowReceipt] = useState(false);

  const [error, setError] =
    useState("");

  const [uncertain, setUncertain] =
    useState(false);
  const [confirming, setConfirming] = useState(false);
  const [chargeSettings, setChargeSettings] = useState(null);
  const [chargeError, setChargeError] = useState(false);
  const [chargeRetry, setChargeRetry] = useState(0);
  const [applyServiceCharge, setApplyServiceCharge] = useState(initialServiceCharge);
  const [bankDetails, setBankDetails] = useState(null);
  const [bankError, setBankError] = useState("");
  const direct = Boolean(order.requestFingerprint);
  const eligibleCents = order.serviceEligibleCents ?? 0;

  useEffect(() => {
    if (!direct || !isOnline || eligibleCents <= 0) return;
    let active = true;
    getServiceChargeSettings(profile.restaurantId).then((settings) => {
      if (active) { setChargeSettings(settings); setChargeError(false); }
    }).catch(() => { if (active) setChargeError(true); });
    return () => { active = false; };
  }, [direct, isOnline, eligibleCents, profile.restaurantId, chargeRetry]);

  const busyRef = useRef(false);

  const originalTotalCents =
    toCents(order.total);

  const enteredDiscount =
    Number(discountValue || 0);

  const invalidDiscount =
    !Number.isFinite(enteredDiscount) ||
    enteredDiscount < 0 ||
    (
      discountType === "percentage" &&
      enteredDiscount >= 100
    ) ||
    (
      discountType === "fixed" &&
      toCents(enteredDiscount) >=
        originalTotalCents
    );

  let discountCents = 0;

  if (!invalidDiscount && canDiscount) {
    if (discountType === "fixed") {
      discountCents =
        toCents(enteredDiscount);
    }

    if (discountType === "percentage") {
      const rate = toCents(enteredDiscount);
      discountCents = Math.floor(originalTotalCents / 10000) * rate
        + Math.round((originalTotalCents % 10000) * rate / 10000);
    }
  }

  const configuredRateBps = chargeSettings?.rateBps;
  const canApplyServiceCharge = direct && isOnline && !chargeError &&
    chargeSettings?.enabled === true && Number.isInteger(configuredRateBps) &&
    configuredRateBps > 0 && eligibleCents > 0;
  const serviceChargeRateBps = canApplyServiceCharge ? configuredRateBps : 0;
  const serviceChargeSelected = canApplyServiceCharge && applyServiceCharge;
  const serviceChargePending = direct && applyServiceCharge && !canApplyServiceCharge;
  const chargeCents = serviceChargeSelected ? calculateServiceCharge(eligibleCents, serviceChargeRateBps) : 0;
  const payableCents =
    originalTotalCents -
    discountCents + chargeCents;

  const payable =
    payableCents / 100;

  useEffect(() => {
    if (method !== "transfer" || !isOnline || result) return;
    let current = true;
    loadBankDetails(profile.restaurantId).then((details) => {
      if (!current) return;
      setBankDetails(details);
      setBankError(details ? "" : "Ask an admin to configure online payment details.");
    }).catch(() => {
      if (current) {
        setBankDetails(null);
        setBankError("Could not load bank details for the customer display.");
      }
    });
    return () => { current = false; };
  }, [method, isOnline, result, profile.restaurantId]);

  useEffect(() => {
    if (method !== "transfer" || !isOnline || result || !bankDetails || invalidDiscount || payableCents <= 0) return;
    const publish = () => publishTransfer(bankDetails, payableCents);
    publish();
    const timer = window.setInterval(publish, 5000);
    return () => {
      window.clearInterval(timer);
      publishTransfer(null);
    };
  }, [method, isOnline, result, bankDetails, invalidDiscount, payableCents]);

  const receivedCents =
    toCents(Number(received || 0));

  const changeCents =
    method === "cash"
      ? Math.max(
          0,
          receivedCents - payableCents
        )
      : 0;

  const insufficientCash =
    method === "cash" &&
    (
      !Number.isFinite(receivedCents) ||
      receivedCents < payableCents
    );

  const canSubmit =
    isOnline &&
    !processing &&
    !serviceChargePending &&
    !invalidDiscount &&
    originalTotalCents > discountCents &&
    !insufficientCash &&
    (
      method === "cash" ||
      reference.trim().length > 0
    );

  const fieldsLocked =
    processing || uncertain;

  async function handlePayment() {
    if (!canSubmit || busyRef.current) {
      return;
    }

    busyRef.current = true;
    setConfirming(false);

    try {
      setProcessing(true);
      setError("");

      const existing = await findPayment(profile.restaurantId, order.id);
      const scope = { projectId: db.app.options.projectId, restaurantId: profile.restaurantId };
      const submitPayment = () => completePayment({
          orderId: order.id,

          paymentMethod: method,

          amountReceived:
            method === "cash"
              ? receivedCents / 100
              : payable,

          discountType:
            canDiscount
              ? discountType
              : "none",

          discountValue:
            canDiscount &&
            discountType !== "none"
              ? enteredDiscount
              : 0,

          reference:
            method === "cash"
              ? ""
              : reference.trim(),

          expectedTotal:
            originalTotalCents / 100,
          expectedTicketCount: order.ticketCount,
          direct,
          applyServiceCharge: serviceChargeSelected,
          expectedServiceChargeRateBps: serviceChargeRateBps,
          restaurantId: profile.restaurantId,
          userId: user.uid,
        });
      const payment = existing ?? await (order.requestFingerprint
        ? submitPayment()
        : withCheckoutGuard(scope, order, submitPayment));

      setResult(payment);
      setUncertain(false);

      toast.success(
        payment.alreadyPaid
          ? "Order was already paid."
          : "Payment completed successfully."
      );

    } catch (err) {
      console.error(
        "Payment failed:",
        err.code,
        err.message
      );

      const rejectedCodes = [
        "invalid-argument", "permission-denied", "failed-precondition",
        "functions/invalid-argument",
        "functions/permission-denied",
        "functions/failed-precondition",
        "functions/not-found",
        "functions/unauthenticated",
      ];

      const rejected = !uncertain && rejectedCodes.includes(err.code);

      setUncertain(!rejected);

      setError(
        rejected
          ? err.message
          : "Payment status is uncertain. Do not collect money again. Check or retry the same payment."
      );

      toast.error(
        rejected
          ? err.message
          : "Unable to confirm payment status."
      );

    } finally {
      busyRef.current = false;
      setProcessing(false);
    }
  }

  function handleFinish() {
    onSuccess?.(result);
    onClose();
  }

  if (result) {
    return (
      <>
      <ManagementDialog label="Payment result" className="checkout-modal" onClose={handleFinish}>
          <div className="payment-success">

            <div className="payment-success-icon">
              <CheckCircle2 size={48} />
            </div>

            <h2>
              {result.alreadyPaid
                ? "Order already paid"
                : "Payment successful"}
            </h2>

            <p>
              {order.tableName}
              {" · "}
              {order.orderNumber}
            </p>

            <h1>
              {formatCurrency(result.total)}
            </h1>

            <div className="payment-success-details">

              <div className="payment-detail-row">
                <span>Receipt number</span>

                <strong>
                  {result.receiptNumber}
                </strong>
              </div>

              <div className="payment-detail-row">
                <span>Payment method</span>

                <strong>
                  {result.paymentMethod}
                </strong>
              </div>

              <div className="payment-detail-row">
                <span>Amount received</span>
                <strong>{formatCurrency(result.amountReceived)}</strong>
              </div>

              {result.paymentMethod === "cash" && <div className="payment-detail-row">
                <span>Change {result.alreadyPaid ? "recorded" : "to customer"}</span>

                <strong>
                  {formatCurrency(
                    result.changeAmount
                  )}
                </strong>
              </div>}

            </div>

            {result.alreadyPaid && (
              <div className="management-notice">
                This payment was previously
                recorded. Do not collect or
                return cash a second time.
              </div>
            )}

            <div className="payment-completed-label">
              <CheckCircle2 size={18} />

              {result.tableReleased
                ? "Order completed and table released"
                : "Takeaway payment recorded"}
            </div>

            <button
              type="button"
              className="management-primary"
              onClick={() => setShowReceipt(true)}
              disabled={!result.paymentId}
            >
              <Printer size={18} /> Print receipt
            </button>

            <button
              type="button"
              className="management-secondary"
              onClick={handleFinish}
            >
              Done
            </button>

          </div>
        </ManagementDialog>
        {showReceipt && (
          <ReceiptModal key={result.paymentId} restaurantId={profile.restaurantId}
            paymentId={result.paymentId} onClose={() => setShowReceipt(false)}
            onPrintFinished={handleFinish} />
        )}
      </>
    );
  }

  return (
    <>
    <ManagementDialog label="Checkout" className="checkout-modal checkout-editor" busy={processing} onClose={onClose}>

        <div className="management-modal-header">

          <div>
            <h2 id="checkout-title">
              Checkout
            </h2>

            <p>
              {order.tableName}
              {" · "}
              {order.orderNumber}
            </p>
          </div>

          <button
            type="button"
            className="modal-close"
            disabled={fieldsLocked}
            onClick={onClose}
            aria-label="Close checkout"
          >
            <X size={22} />
          </button>

        </div>

        <form
          className="checkout-content"
          onSubmit={(event) => {
            event.preventDefault();
            if (canSubmit) setConfirming(true);
          }}
        >

          {!isOnline && (
            <div className="management-notice">
              Internet connection required
              to complete payment.
            </div>
          )}

          {error && (
            <div className="management-error" role="alert">
              {error}
            </div>
          )}

          <div className="checkout-summary">

            <div className="checkout-section-title">
              <ReceiptText size={20} />
              <h3>Order summary</h3>
            </div>

            {order.items?.map(
              (item, index) => (
                <div
                  className="checkout-order-item"
                  key={index}
                >
                  <span className="checkout-item-qty">
                    {item.quantity}×
                  </span>

                  <div>
                    <strong>
                      {item.productName}
                    </strong>

                    <small>
                      {item.variantName}
                    </small>
                  </div>

                  <strong>
                    {formatCurrency(
                      item.lineTotal
                    )}
                  </strong>
                </div>
              )
            )}

            <div className="payment-detail-row">
              <span>Subtotal</span>

              <strong>
                {formatCurrency(
                  order.subtotal
                )}
              </strong>
            </div>

            {canDiscount && (
              <div className="checkout-discount">

                <label className="management-field">
                  <span>Discount type</span>

                  <select
                    disabled={fieldsLocked}
                    value={discountType}
                    onChange={(e) => {
                      setDiscountType(
                        e.target.value
                      );

                      setDiscountValue("");
                    }}
                  >
                    <option value="none">
                      No discount
                    </option>

                    <option value="fixed">
                      Fixed amount
                    </option>

                    <option value="percentage">
                      Percentage
                    </option>
                  </select>
                </label>

                {discountType !== "none" && (
                  <label className="management-field">

                    <span>
                      {discountType === "fixed"
                        ? "Discount amount (LKR)"
                        : "Discount percentage"}
                    </span>

                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      max={
                        discountType === "fixed"
                          ? order.total
                          : 100
                      }
                      disabled={fieldsLocked}
                      value={discountValue}
                      onChange={(e) =>
                        setDiscountValue(
                          e.target.value
                        )
                      }
                    />

                  </label>
                )}

              </div>
            )}

            {(invalidDiscount || originalTotalCents <= discountCents) && (
              <p className="checkout-error">
                Enter a valid discount.
              </p>
            )}

            <div className="payment-detail-row">
              <span>Discount</span>

              <strong>
                - {formatCurrency(
                  discountCents / 100
                )}
              </strong>
            </div>

            {direct && (
              <>
                <AccessibleCheckbox
                  label={serviceChargeRateBps > 0 ? `Apply service charge (${serviceChargeRateBps / 100}%)` : "Apply service charge"}
                  description={eligibleCents <= 0 ? "This bill has no eligible items. A manager can enable service charge for products before they are added to a bill."
                    : chargeError ? "Service charge settings could not be loaded."
                      : canApplyServiceCharge ? `${formatCurrency(calculateServiceCharge(eligibleCents, serviceChargeRateBps) / 100)} on ${formatCurrency(eligibleCents / 100)} of eligible food.`
                        : !isOnline ? "Connect to apply a service charge."
                          : chargeSettings ? "Service charge is disabled in Settings." : "Loading service charge settings…"}
                  checked={applyServiceCharge}
                  disabled={fieldsLocked || (!canApplyServiceCharge && !applyServiceCharge)}
                  onChange={(selected) => {
                    setApplyServiceCharge(selected);
                    onServiceChargeChange?.(selected);
                  }}
                />
                {chargeError && isOnline && eligibleCents > 0 && (
                  <button type="button" className="management-secondary" disabled={fieldsLocked}
                    onClick={() => {
                      setChargeError(false);
                      setChargeSettings(null);
                      setChargeRetry((retry) => retry + 1);
                    }}>Retry loading service charge</button>
                )}
                {serviceChargeSelected && (
                  <div className="payment-detail-row">
                    <span>Service charge added</span><strong>{formatCurrency(chargeCents / 100)}</strong>
                  </div>
                )}
              </>
            )}
            <LiveStatus message={`Amount payable ${formatCurrency(payable)}`} />
            <div className="checkout-total">
              <span>Amount payable</span>

              <strong>
                {formatCurrency(payable)}
              </strong>
            </div>

          </div>

          <section className="checkout-payment" aria-labelledby="checkout-method-title">
            <div className="checkout-section-title">
              <Wallet size={20} aria-hidden="true" />
              <h3 id="checkout-method-title">Payment method</h3>
            </div>

            <div className="payment-methods">

              {paymentMethods.map((item) => (
                <button
                  type="button"
                  key={item.id}
                  disabled={fieldsLocked}
                  aria-pressed={method === item.id}
                  className={`payment-method ${
                    method === item.id
                      ? "selected"
                      : ""
                  }`}
                  onClick={() =>
                    setMethod(item.id)
                  }
                >
                  <item.icon size={22} aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              ))}

            </div>

            {method === "cash" ? (
              <div className="cash-payment-section">

                <label className="management-field">
                  <span>Cash received (LKR)</span>

                  <input
                    type="number"
                    required
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    placeholder="0.00"
                    value={received}
                    disabled={fieldsLocked}
                    onChange={(e) =>
                      setReceived(e.target.value)
                    }
                  />
                </label>

                <div className="cash-quick-buttons">

                  <button
                    type="button"
                    className="management-secondary"
                    disabled={fieldsLocked}
                    onClick={() =>
                      setReceived(
                        payable.toFixed(2)
                      )
                    }
                  >
                    Exact amount
                  </button>

                  {[1000, 2000, 5000, 10000]
                    .filter(
                      (amount) =>
                        amount >= payable
                    )
                    .map((amount) => (
                      <button
                        type="button"
                        className="management-secondary"
                        key={amount}
                        disabled={fieldsLocked}
                        onClick={() =>
                          setReceived(
                            String(amount)
                          )
                        }
                      >
                        {formatCurrency(amount)}
                      </button>
                    ))}

                </div>

                <div className="checkout-change">

                  <div>
                    <span>
                      Change to customer
                    </span>
                    <small>
                      Cash balance
                    </small>
                  </div>

                  <strong>
                    {formatCurrency(
                      changeCents / 100
                    )}
                  </strong>

                </div>

                {received !== "" &&
                  insufficientCash && (
                    <p className="checkout-error">
                      Insufficient cash received.
                    </p>
                  )}

              </div>
            ) : (
              <div className="noncash-payment">
                {method === "transfer" && bankError && <p role="status">{bankError}</p>}

                <label className="management-field">

                  <span>
                    Transaction reference
                  </span>

                  <input
                    required
                    maxLength={100}
                    disabled={fieldsLocked}
                    value={reference}
                    placeholder="Enter reference number"
                    onChange={(e) =>
                      setReference(e.target.value)
                    }
                  />

                </label>

                <p className="payment-help">
                  Verify the payment on your
                  card terminal or bank account
                  before confirming.
                </p>

              </div>
            )}

            <button
              type="submit"
              className="management-primary checkout-submit"
              disabled={!canSubmit}
            >
              {processing ? (
                <LoaderCircle
                  size={21}
                  className="auth-spinner"
                />
              ) : (
                <CheckCircle2 size={21} />
              )}

              {processing
                ? "Processing payment..."
                : uncertain
                ? "Check or retry payment"
                : "Complete payment"}
            </button>

            <p className="payment-help">
              {order.orderType === "takeaway"
                ? "Completing payment marks this takeaway bill as paid."
                : "Completing payment closes this bill and releases the dining table."}
            </p>
          </section>

        </form>

      </ManagementDialog>
      {confirming && (
        <ManagementDialog label="Confirm payment" onClose={() => setConfirming(false)}>
          <header className="management-modal-header"><h2>Confirm payment</h2></header>
          <div className="management-modal-body">
            <p>{uncertain ? "Check or retry the previous payment?" : `Record a payment of ${formatCurrency(payable)}?`}</p>
          </div>
          <footer className="management-modal-footer">
            <button type="button" className="management-secondary" autoFocus onClick={() => setConfirming(false)}>Cancel</button>
            <button type="button" className="management-primary" disabled={!canSubmit} onClick={handlePayment}>
              {uncertain ? "Check or retry" : "Record payment"}
            </button>
          </footer>
        </ManagementDialog>
      )}
    </>
  );
}

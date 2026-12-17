import {
  useEffect,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";

import ManagementDialog from "../ManagementDialog";
import { AccessibleCheckbox } from "../ui";
import { calculateServiceCharge, getServiceChargeSettings } from "../../services/serviceChargeService";
import { formatCurrency } from "../../utils/currency";
import { useAuth } from "../../context/useAuth";

import {
  Printer,
  ReceiptText,
  LoaderCircle,
  X,
  AlertCircle,
} from "lucide-react";

import toast from "react-hot-toast";

import {
  getReceipt, getUnpaidBill,
} from "../../services/receiptService";

import {
  createReceiptHTML,
  printReceipt,
} from "../../utils/printReceipt";

import "../../styles/management.css";
import "../../styles/receipt.css";

export default function ReceiptModal({
  restaurantId,
  paymentId,
  orderId,
  applyServiceCharge = false,
  onServiceChargeChange,
  onClose,
  onPrintFinished = onClose,
}) {
  const { user } = useAuth();
  const userId = user?.uid;
  const [receipt, setReceipt] =
    useState(null);

  const [paperWidth, setPaperWidth] =
    useState(80);

  const [loading, setLoading] =
    useState(true);

  const [printing, setPrinting] =
    useState(false);
  const printButton = useRef(null);

  const [error, setError] =
    useState("");

  const [reload, setReload] =
    useState(0);
  const [chargeSettings, setChargeSettings] = useState(null);
  const [chargeError, setChargeError] = useState(false);
  const eligibleCents = receipt?.serviceEligibleCents ?? 0;
  const chargeAvailable = chargeSettings?.enabled === true &&
    chargeSettings.rateBps > 0 && eligibleCents > 0 && Boolean(receipt?.requestFingerprint);
  const chargeCents = chargeAvailable ? calculateServiceCharge(eligibleCents, chargeSettings.rateBps) : 0;
  const preview = chargeAvailable && applyServiceCharge ? {
    ...receipt,
    serviceCharge: chargeCents / 100,
    total: (receipt.totalCents + chargeCents) / 100,
  } : receipt;
  const canEditCharge = Boolean(orderId && onServiceChargeChange);

  useEffect(() => {
    if (!canEditCharge) return;
    let current = true;
    getServiceChargeSettings(restaurantId).then((settings) => {
      if (current) setChargeSettings(settings);
    }).catch(() => { if (current) setChargeError(true); });
    return () => { current = false; };
  }, [canEditCharge, orderId, restaurantId]);

  useEffect(() => {
    let active = true;

    (orderId ? getUnpaidBill : getReceipt)(
      restaurantId,
      orderId || paymentId,
      userId
    )
      .then((result) => {
        if (!active) return;

        setReceipt(result);

        setPaperWidth(
          result.receiptSettings.paperWidth === 58
            ? 58
            : 80
        );
      })
      .catch((err) => {
        if (active) {
          setError(err.message);
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };

  }, [
    restaurantId,
    paymentId,
    orderId,
    userId,
    reload,
  ]);

  async function handlePrint() {
    if (!receipt || printing) return;

    try {
      setPrinting(true);

      await printReceipt(
        preview,
        paperWidth
      );

    } catch (err) {
      toast.error(err.message || "Unable to print the receipt.");
      flushSync(() => setPrinting(false));
      printButton.current?.focus({ preventScroll: true });
      return;
    }

    onPrintFinished();
  }

  return (
    <ManagementDialog label={orderId ? "Unpaid bill" : "Customer receipt"} className="receipt-modal" busy={printing} onClose={onClose}>

        <div className="management-modal-header">

          <div>
            <h2 id="receipt-title">
              {orderId ? "Unpaid bill" : "Customer receipt"}
            </h2>

            <p>
              {orderId ? "Preview the bill before payment." : "Preview and print the paid receipt."}
            </p>
          </div>

          <button type="button" className="management-primary" ref={printButton}
            disabled={!receipt || loading || printing} onClick={handlePrint}>
            <Printer size={20} aria-hidden="true" />
            {printing ? "Printing…" : orderId ? "Print bill" : "Print receipt"}
          </button>

          <button
            type="button"
            className="modal-close"
            disabled={printing}
            onClick={onClose}
            aria-label="Close receipt"
          >
            <X size={22} />
          </button>

        </div>

        <div className="receipt-modal-content">

          {loading ? (
            <div className="module-empty">

              <LoaderCircle
                className="auth-spinner"
                size={35}
              />

              <p>Loading receipt...</p>

            </div>
          ) : error ? (
            <>
              <div className="management-error">
                {error}
              </div>

              <button
                className="management-secondary"
                type="button"
                onClick={() => {
                  setLoading(true);
                  setError("");
                  setReload((value) => value + 1);
                }}
              >
                Try again
              </button>
            </>
          ) : receipt && (
            <>

              {receipt.legacyReceipt && (
                <div className="receipt-notice">

                  <AlertCircle size={18} />

                  <span>
                    Historical receipt reconstructed
                    from existing records.
                    Original branding may differ.
                  </span>

                </div>
              )}
              {receipt.fromCache && <p className="receipt-notice">Printing a previously saved receipt from this device.</p>}

              {orderId && onServiceChargeChange && (
                <AccessibleCheckbox
                  label={chargeAvailable ? `Add service charge (${chargeSettings.rateBps / 100}%)` : "Add service charge"}
                  checked={chargeAvailable && applyServiceCharge}
                  disabled={!chargeAvailable || printing}
                  description={chargeAvailable ? `${formatCurrency(chargeCents / 100)} rounded to the nearest Rs. 10` :
                    chargeError ? "Service charge settings could not be loaded." :
                    eligibleCents <= 0 ? "This bill has no eligible items." : "Service charge is unavailable for this bill."}
                  onChange={onServiceChargeChange}
                />
              )}
              <div className="receipt-paper-options">

                {[58, 80].map((width) => (
                  <button
                    type="button"
                    key={width}
                    aria-pressed={paperWidth === width}
                    className={`receipt-paper-option ${
                      paperWidth === width
                        ? "selected"
                        : ""
                    }`}
                    onClick={() =>
                      setPaperWidth(width)
                    }
                  >
                    <Printer size={22} />

                    <strong>{width} mm</strong>

                    <span>
                      {width === 58
                        ? "Compact receipt"
                        : "Standard receipt"}
                    </span>
                  </button>
                ))}

              </div>

              <div className="receipt-preview">

                <iframe
                  title="Receipt print preview"
                  sandbox=""
                  srcDoc={createReceiptHTML(
                    preview,
                    paperWidth
                  )}
                  style={{
                    width: paperWidth === 58
                      ? "58mm"
                      : "80mm",
                  }}
                />

              </div>

              <div className="receipt-modal-actions">

                <button
                  type="button"
                  className="management-secondary"
                  disabled={printing}
                  onClick={onClose}
                >
                  Close
                </button>

              </div>

            </>
          )}

        </div>

        <div className="receipt-modal-footer">
          <ReceiptText size={16} />

          Original payment information
        </div>

      </ManagementDialog>
  );
}

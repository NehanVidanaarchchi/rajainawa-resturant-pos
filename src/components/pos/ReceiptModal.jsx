import {
  useEffect,
  useState,
} from "react";

import ManagementDialog from "../ManagementDialog";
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
  onClose,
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

  const [error, setError] =
    useState("");

  const [reload, setReload] =
    useState(0);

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
        receipt,
        paperWidth
      );

    } catch (err) {
      toast.error(err.message);

    } finally {
      setPrinting(false);
    }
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

          <button
            type="button"
            className="modal-close"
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
                    receipt,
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
                  onClick={onClose}
                >
                  Close
                </button>

                <button
                  type="button"
                  className="management-primary"
                  disabled={printing}
                  onClick={handlePrint}
                >
                  <Printer size={20} />

                  {printing
                    ? "Opening printer..."
                    : orderId ? "Print bill" : "Print receipt"}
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

import {
  useEffect,
  useState,
} from "react";

import {
  Store,
  Printer,
  ReceiptText,
  ImagePlus,
  Save,
  LoaderCircle,
  Trash2,
} from "lucide-react";

import toast from "react-hot-toast";

import {
  useAuth,
} from "../../context/useAuth";

import useNetwork from
  "../../hooks/useNetwork";

import {
  defaultReceiptSettings,
  getReceiptSettings,
  saveReceiptSettings,
} from "../../services/receiptService";

import {
  compressImage,
} from "../../utils/imageUtils";

import {
  createReceiptHTML,
} from "../../utils/printReceipt";

import "../../styles/management.css";
import "../../styles/receipt.css";
import ServiceChargeSettings from "../../components/admin/ServiceChargeSettings";
import OnlinePaymentDetails from "../../components/admin/OnlinePaymentDetails";

export default function Settings() {
  const { profile, user } = useAuth();
  return <ReceiptSettings key={JSON.stringify([user.uid, profile.restaurantId])} profile={profile} />;
}

function ReceiptSettings({ profile }) {
  const restaurantId =
    profile?.restaurantId;

  const isOnline = useNetwork();

  const [form, setForm] =
    useState({ ...defaultReceiptSettings });

  const [loading, setLoading] =
    useState(true);

  const [saving, setSaving] =
    useState(false);

  const [imageLoading, setImageLoading] =
    useState(false);

  const [error, setError] =
    useState("");

  const [reload, setReload] =
    useState(0);
  const [previewTime] = useState(() => Date.now());

  useEffect(() => {
    let active = true;

    if (!restaurantId) return;

    getReceiptSettings(restaurantId)
      .then((settings) => {
        if (active) {
          setForm(settings);
        }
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

  }, [restaurantId, reload]);

  function updateField(key, value) {
    setForm((previous) => ({
      ...previous,
      [key]: value,
    }));
  }

  async function handleLogo(event) {
    const file = event.target.files?.[0];

    if (!file) return;

    try {
      setImageLoading(true);

      const logoUrl =
        await compressImage(file, 80 * 1024, {
          maxWidth: 384, maxHeight: 280, initialQuality: 0.95, qualityStep: 0.05,
        });

      setForm((previous) => ({
        ...previous,
        logoUrl,
        showLogo: true,
      }));

      toast.success("Logo ready.");

    } catch (err) {
      toast.error(err.message);

    } finally {
      setImageLoading(false);
      event.target.value = "";
    }
  }

  async function handleSave(event) {
    event.preventDefault();

    if (
      !isOnline ||
      saving ||
      imageLoading ||
      loading ||
      error
    ) return;

    try {
      setSaving(true);

      await saveReceiptSettings(
        restaurantId,
        form
      );

      toast.success(
        "Receipt settings saved."
      );

    } catch (err) {
      toast.error(err.message);

    } finally {
      setSaving(false);
    }
  }

  const sampleReceipt = {
    receiptNumber: "PREVIEW",
    orderNumber: "PREVIEW",
    tableName: "Table 01",
    cashierName: profile?.name || "Cashier",

    createdAt: previewTime,

    items: [
      {
        productName: "Sample food item",
        variantName: "Normal",
        quantity: 2,
        unitPrice: 500,
        lineTotal: 1000,
      },
    ],

    subtotal: 1000,
    discountAmount: 0,
    total: 1000,
    paymentMethod: "cash",
    amountReceived: 1500,
    changeAmount: 500,

    receiptSettings: form,
  };

  if (loading) {
    return (
      <div className="module-empty">

        <LoaderCircle
          size={35}
          className="auth-spinner"
        />

        <p>Loading settings...</p>

      </div>
    );
  }

  if (error) {
    return (
      <div className="dashboard-panel">

        <div className="management-error">
          {error}
        </div>

        <button
          className="management-secondary"
          onClick={() => {
            setLoading(true);
            setError("");
            setReload((value) => value + 1);
          }}
        >
          Reload settings
        </button>

      </div>
    );
  }

  return (
    <section className="management-page">

      <div className="page-heading">
        <div>
          <span className="page-eyebrow">
            SYSTEM CONFIGURATION
          </span>

          <h1>Restaurant settings</h1>

          <p>
            Configure receipt branding
            and printer preferences.
          </p>
        </div>
      </div>

      {!isOnline && (
        <div className="management-notice">
          Connect to the internet to save settings.
        </div>
      )}

      <ServiceChargeSettings restaurantId={restaurantId} isOnline={isOnline} />
      <OnlinePaymentDetails restaurantId={restaurantId} isOnline={isOnline} />

      <div className="receipt-settings-grid">

        <form onSubmit={handleSave}>

          <article className="dashboard-panel">

            <div className="panel-heading">
              <div>
                <h2>Restaurant information</h2>

                <p>
                  Information displayed on receipts.
                </p>
              </div>

              <Store size={22} />
            </div>

            <div className="receipt-settings-fields">

              <label className="management-field">
                <span>Restaurant name</span>

                <input
                  required
                  maxLength={100}
                  value={form.restaurantName}
                  onChange={(e) =>
                    updateField(
                      "restaurantName",
                      e.target.value
                    )
                  }
                />
              </label>

              <label className="management-field">
                <span>Restaurant address</span>

                <textarea
                  rows={3}
                  maxLength={300}
                  value={form.address}
                  placeholder="Enter restaurant address"
                  onChange={(e) =>
                    updateField(
                      "address",
                      e.target.value
                    )
                  }
                />
              </label>

              <label className="management-field">
                <span>Contact number</span>

                <input
                  type="tel"
                  maxLength={50}
                  value={form.phone}
                  placeholder="Enter contact number"
                  onChange={(e) =>
                    updateField(
                      "phone",
                      e.target.value
                    )
                  }
                />
              </label>

              <label className="product-image-upload">

                {imageLoading ? (
                  <LoaderCircle
                    className="auth-spinner"
                    size={30}
                  />
                ) : form.logoUrl ? (
                  <img
                    src={form.logoUrl}
                    alt="Restaurant logo"
                  />
                ) : (
                  <>
                    <ImagePlus size={32} />

                    <strong>
                      Upload restaurant logo
                    </strong>

                    <small>
                      JPG, PNG or WebP
                    </small>
                  </>
                )}

                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={saving || imageLoading}
                  onChange={handleLogo}
                />

              </label>

              {form.logoUrl && (
                <button
                  type="button"
                  className="management-secondary"
                  disabled={saving || imageLoading}
                  onClick={() =>
                    setForm((previous) => ({
                      ...previous,
                      logoUrl: "",
                      showLogo: false,
                    }))
                  }
                >
                  <Trash2 size={17} />
                  Remove logo
                </button>
              )}

              <label className="management-check">

                <input
                  type="checkbox"
                  checked={form.showLogo}
                  disabled={!form.logoUrl}
                  onChange={(e) =>
                    updateField(
                      "showLogo",
                      e.target.checked
                    )
                  }
                />

                Display logo on receipts

              </label>

            </div>

          </article>

          <article className="dashboard-panel">

            <div className="panel-heading">

              <div>
                <h2>Printer configuration</h2>

                <p>
                  Default thermal printer paper width.
                </p>
              </div>

              <Printer size={22} />

            </div>

            <div className="receipt-settings-fields">

              <div className="receipt-paper-options">

                {[58, 80].map((width) => (
                  <button
                    type="button"
                    key={width}
                    className={`receipt-paper-option ${
                      Number(form.paperWidth) === width
                        ? "selected"
                        : ""
                    }`}
                    onClick={() =>
                      updateField(
                        "paperWidth",
                        width
                      )
                    }
                  >
                    <Printer size={25} />

                    <strong>{width} mm</strong>

                    <span>
                      {width === 58
                        ? "Compact"
                        : "Standard"}
                    </span>
                  </button>
                ))}

              </div>

              <label className="management-field">
                <span>Receipt footer message</span>

                <textarea
                  rows={3}
                  maxLength={300}
                  value={form.footer}
                  onChange={(e) =>
                    updateField(
                      "footer",
                      e.target.value
                    )
                  }
                />
              </label>

              <button
                type="submit"
                className="management-primary"
                disabled={
                  !isOnline ||
                  saving ||
                  imageLoading
                }
              >
                <Save size={18} />

                {saving
                  ? "Saving settings..."
                  : "Save settings"}
              </button>

            </div>

          </article>

        </form>

        <article className="dashboard-panel receipt-settings-preview">

          <div className="panel-heading">

            <div>
              <h2>Live receipt preview</h2>

              <p>
                Sample bill for design preview only.
              </p>
            </div>

            <ReceiptText size={23} />

          </div>

          <div className="receipt-preview">

            <iframe
              title="Live receipt settings preview"
              sandbox=""
              srcDoc={createReceiptHTML(
                sampleReceipt,
                form.paperWidth
              )}
              style={{
                width: Number(form.paperWidth) === 58
                  ? "58mm"
                  : "80mm",
              }}
            />

          </div>

        </article>

      </div>

    </section>
  );
}

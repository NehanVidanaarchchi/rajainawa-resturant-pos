import {
  doc,
  getDocFromServer,
  setDoc,
  serverTimestamp,
} from "firebase/firestore";

import { auth, db } from "../config/firebase";
import { localDB } from "../database/localDB";
import { toMilliseconds } from "../utils/timeUtils";

export const defaultReceiptSettings = {
  restaurantName: "Rajainawa Restaurant",
  address: "",
  phone: "",
  logoUrl: "",
  showLogo: false,
  paperWidth: 80,
  footer: "Thank you for dining with us!",
};

function validateRestaurantId(restaurantId) {
  if (
    typeof restaurantId !== "string" ||
    !restaurantId ||
    restaurantId.includes("/")
  ) {
    throw new Error("Invalid restaurant ID.");
  }
}

export async function getReceiptSettings(
  restaurantId
) {
  validateRestaurantId(restaurantId);

  const ref = doc(
    db,
    "restaurants",
    restaurantId,
    "settings",
    "receipt"
  );

  const snapshot = await getDocFromServer(ref);
  if (snapshot.exists()) return { ...defaultReceiptSettings, ...snapshot.data() };
  const general = await getDocFromServer(doc(db, "restaurants", restaurantId, "settings", "general"));

  return {
    ...defaultReceiptSettings,
    restaurantName: general.data()?.restaurantName || defaultReceiptSettings.restaurantName,
  };
}

export async function saveReceiptSettings(
  restaurantId,
  settings
) {
  validateRestaurantId(restaurantId);

  const restaurantName =
    String(settings.restaurantName || "").trim();

  const address =
    String(settings.address || "").trim();

  const phone =
    String(settings.phone || "").trim();

  const footer =
    String(settings.footer || "").trim();

  const logoUrl =
    String(settings.logoUrl || "");

  if (!restaurantName || restaurantName.length > 100) {
    throw new Error("Enter a valid restaurant name.");
  }

  if (
    address.length > 300 ||
    phone.length > 50 ||
    footer.length > 300
  ) {
    throw new Error("Receipt information is too long.");
  }

  if (![58, 80].includes(Number(settings.paperWidth))) {
    throw new Error("Invalid receipt paper width.");
  }

  if (
    logoUrl &&
    (
      !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(logoUrl) ||
      logoUrl.length > 80 * 1024
    )
  ) {
    throw new Error("Invalid restaurant logo.");
  }

  const ref = doc(
    db,
    "restaurants",
    restaurantId,
    "settings",
    "receipt"
  );

  await setDoc(
    ref,
    {
      restaurantName,
      address,
      phone,
      footer,
      logoUrl,

      showLogo:
        Boolean(logoUrl) && settings.showLogo === true,

      paperWidth:
        Number(settings.paperWidth),

      updatedAt:
        serverTimestamp(),
    }
  );
}

async function readReceipt(
  restaurantId,
  paymentId
) {
  validateRestaurantId(restaurantId);

  if (typeof paymentId !== "string" || !paymentId || paymentId.includes("/")) {
    throw new Error("Payment ID is missing.");
  }

  const paymentRef = doc(
    db,
    "restaurants",
    restaurantId,
    "payments",
    paymentId
  );

  const paymentSnapshot =
    await getDocFromServer(paymentRef);

  if (!paymentSnapshot.exists()) {
    throw Object.assign(new Error("Payment record not found."), { code: "not-found" });
  }

  const payment = paymentSnapshot.data();

  if (payment.status !== "completed") {
    throw new Error(
      "Only completed payments can be printed."
    );
  }

  let items = payment.items;

  let receiptSettings =
    payment.receiptSettings;

  let legacyReceipt = false;

  // Support payments created before Phase 10.

  if (!Array.isArray(items)) {
    const orderRef = doc(
      db,
      "restaurants",
      restaurantId,
      "orders",
      payment.orderId
    );

    const orderSnapshot =
      await getDocFromServer(orderRef);

    if (!orderSnapshot.exists()) {
      throw new Error(
        "Original order details are unavailable."
      );
    }

    const order = orderSnapshot.data();

    if (order.paymentStatus !== "paid" || (order.paymentId && order.paymentId !== paymentId)) {
      throw new Error(
        "Original order payment requires review."
      );
    }

    items = order.items || [];
    legacyReceipt = true;
  }

  if (!receiptSettings) {
    receiptSettings =
      await getReceiptSettings(restaurantId);

    legacyReceipt = true;
  }

  if (!items.length) {
    throw new Error("Receipt has no food items.");
  }

  return {
    ...payment,

    id: paymentSnapshot.id,

    items,

    receiptSettings: {
      ...defaultReceiptSettings,
      ...receiptSettings,
    },

    legacyReceipt,
  };
}

export async function getUnpaidBill(restaurantId, orderId, userId) {
  validateRestaurantId(restaurantId);
  if (!userId || auth.currentUser?.uid !== userId) throw new Error("Sign in to print this bill.");
  const snapshot = await getDocFromServer(doc(db, "restaurants", restaurantId, "orders", orderId));
  const order = snapshot.data();
  if (order?.paymentStatus !== "unpaid" || order.status === "cancelled" || !order.items?.length) {
    throw new Error("This order no longer has an unpaid bill. Refresh the order.");
  }
  const receiptSettings = await getReceiptSettings(restaurantId);
  if (auth.currentUser?.uid !== userId) throw new Error("Sign in to print this bill.");
  return { ...order, unpaid: true, receiptSettings };
}

export async function getReceipt(restaurantId, paymentId, userId) {
  if (!userId || auth.currentUser?.uid !== userId) throw new Error("Sign in to view this receipt.");
  const key = JSON.stringify(["receipt", db.app.options.projectId, restaurantId, userId, paymentId]);
  if (navigator.onLine) {
    try {
      const receipt = await readReceipt(restaurantId, paymentId);
      if (auth.currentUser?.uid !== userId) throw new Error("Your sign-in changed.");
      await localDB.settings.put({ key, receipt: { ...receipt, createdAt: toMilliseconds(receipt.createdAt) } })
        .catch((error) => console.error("Receipt cache failed:", error.name));
      return receipt;
    } catch (error) {
      if (["permission-denied", "unauthenticated", "not-found"].includes(error.code)) {
        await localDB.settings.delete(key).catch(() => {});
      }
      if (error.code !== "unavailable" && error.code !== "deadline-exceeded") throw error;
    }
  }
  const cached = await localDB.settings.get(key);
  if (!cached?.receipt) throw new Error("Open this receipt online once before printing it offline.");
  if (auth.currentUser?.uid !== userId) throw new Error("Your sign-in changed.");
  return { ...cached.receipt, fromCache: true };
}

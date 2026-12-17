const {
  onCall,
  HttpsError,
} = require("firebase-functions/v2/https");
const { createHash } = require("node:crypto");

const {
  initializeApp,
} = require("firebase-admin/app");

const {
  getAuth,
} = require("firebase-admin/auth");

const {
  getFirestore,
  FieldValue,
} = require("firebase-admin/firestore");

initializeApp();

const db = getFirestore();
const auth = getAuth();

const options = {
  region: "asia-south1",
  maxInstances: 2,
};

const allowedRoles = [
  "admin",
  "cashier",
  "kitchen",
];

/* ==================================
   VERIFY SUPER ADMIN
================================== */

async function verifyStaffManager(request, requireSuperAdmin = false) {
  if (!request.auth) {
    throw new HttpsError(
      "unauthenticated",
      "Please sign in."
    );
  }

  const snapshot = await db
    .collection("users")
    .doc(request.auth.uid)
    .get();

  const profile = snapshot.data();

  if (
    !snapshot.exists ||
    profile.active !== true ||
    profile.role !== "admin" ||
    (requireSuperAdmin && profile.isSuperAdmin !== true) ||
    typeof profile.restaurantId !== "string" ||
    !profile.restaurantId.trim() ||
    profile.restaurantId.includes("/") ||
    typeof profile.username !== "string" ||
    !/^[a-z0-9._-]{3,30}$/.test(profile.username) ||
    request.auth.token.firebase?.sign_in_provider !== "password" ||
    request.auth.token.email !==
      `${profile.username}@neezpos.example`
  ) {
    throw new HttpsError(
      "permission-denied",
      requireSuperAdmin ? "Super Admin access required." : "Administrator access required."
    );
  }

  const account = await auth.getUser(request.auth.uid);
  if (account.disabled || account.email !== request.auth.token.email ||
      request.auth.token.auth_time * 1000 < Date.parse(account.tokensValidAfterTime)) {
    throw new HttpsError("permission-denied", "Sign in again to manage staff.");
  }

  return {
    ...profile,
    uid: request.auth.uid,
  };
}

function verifySuperAdmin(request) {
  return verifyStaffManager(request, true);
}

async function writeStaffAudit(manager, action, targetUid, details = {}) {
  try {
    await db.collection("restaurants").doc(manager.restaurantId).collection("activityLogs").add({
      module: "staff", action, targetUid, details,
      performedBy: manager.uid, performedByName: manager.name || "",
      createdAt: FieldValue.serverTimestamp(),
    });
  } catch (error) {
    console.error("Staff audit log failed", { action, targetUid, code: error.code });
  }
}

/* ==================================
   CREATE STAFF ACCOUNT
================================== */

exports.createStaff = onCall(
  options,
  async (request) => {
    const admin =
      await verifyStaffManager(request);

    const data = request.data || {};

    const name = String(
      data.name || ""
    ).trim();

    const username = String(
      data.username || ""
    ).trim().toLowerCase();

    const contact = String(
      data.contact || ""
    ).trim();

    const role = data.role;

    const pin = typeof data.pin === "string" ? data.pin : "";

    const active = data.active !== false;

    if (!name || name.length > 100) {
      throw new HttpsError(
        "invalid-argument",
        "Enter a valid staff name."
      );
    }

    if (
      !/^[a-z0-9._-]{3,30}$/.test(username)
    ) {
      throw new HttpsError(
        "invalid-argument",
        "Invalid username."
      );
    }

    if (!allowedRoles.includes(role)) {
      throw new HttpsError(
        "invalid-argument",
        "Invalid staff role."
      );
    }
    if (role === "admin" && admin.isSuperAdmin !== true) {
      throw new HttpsError("permission-denied", "Only the Super Admin can create administrator accounts.");
    }

    if (
      !/^\d{6,12}$/.test(pin) ||
      (role === "admin" && pin.length < 8)
    ) {
      throw new HttpsError(
        "invalid-argument",
        "Invalid security PIN."
      );
    }

    if (contact.length > 30 || (data.active !== undefined && typeof data.active !== "boolean")) {
      throw new HttpsError(
        "invalid-argument",
        "Invalid contact number or account status."
      );
    }

    const email =
      `${username}@neezpos.example`;

    let newUser;

    try {
      newUser = await auth.createUser({
        email,
        password: pin,
        displayName: name,
        disabled: true,
      });

      await db
        .collection("users")
        .doc(newUser.uid)
        .create({
          name,
          username,
          contact,
          role,
          active: false,

          restaurantId:
            admin.restaurantId,

          isSuperAdmin: false,

          createdBy: admin.uid,

          createdAt:
            FieldValue.serverTimestamp(),

          updatedAt:
            FieldValue.serverTimestamp(),
        });

      if (active) {
        await auth.updateUser(newUser.uid, { disabled: false });
        await db.collection("users").doc(newUser.uid).update({
          active: true,
          updatedAt: FieldValue.serverTimestamp(),
        });
      }

      await writeStaffAudit(admin, "create", newUser.uid, { role, active });
      return {
        success: true,
        uid: newUser.uid,
        username,
      };

    } catch (error) {
      if (newUser) {
        try {
          const profile = await db.collection("users").doc(newUser.uid).get();
          if (!profile.exists) {
            await auth.deleteUser(newUser.uid);
          } else if (profile.data().active === true) {
            await writeStaffAudit(admin, "create", newUser.uid, { role, active: true });
            return { success: true, uid: newUser.uid, username };
          } else {
            await auth.updateUser(newUser.uid, { disabled: true });
            await writeStaffAudit(admin, "create", newUser.uid, { role, active: false });
            throw new HttpsError("unavailable", "Account created inactive. Refresh the staff list and activate it to retry.");
          }
        } catch (cleanupError) {
          if (cleanupError instanceof HttpsError) throw cleanupError;
          console.error("Staff creation recovery failed:", cleanupError.code);
        }
      }

      if (
        error.code ===
        "auth/email-already-exists"
      ) {
        throw new HttpsError(
          "already-exists",
          "Username already exists."
        );
      }

      console.error(
        "Staff creation failed:",
        error.code
      );

      throw new HttpsError(
        "internal",
        "Unable to create staff account."
      );
    }
  }
);

/* ==================================
   GET STAFF ACCOUNTS
================================== */

exports.getStaff = onCall(
  options,
  async (request) => {
    try {
      const admin = await verifyStaffManager(request);
      const snapshot = await db.collection("users").where("restaurantId", "==", admin.restaurantId).get();
      const staff = snapshot.docs.flatMap((document) => {
        const data = document.data();
        const isSuperAdmin = data.isSuperAdmin === true;
        if (admin.isSuperAdmin !== true && document.id !== admin.uid &&
            (isSuperAdmin || !["cashier", "kitchen"].includes(data.role))) {
          return [];
        }
        return [{
          id: document.id,
          name: typeof data.name === "string" ? data.name : "",
          username: typeof data.username === "string" ? data.username : "",
          contact: typeof data.contact === "string" ? data.contact : typeof data.phone === "string" ? data.phone : "",
          role: typeof data.role === "string" ? data.role : "",
          active: data.active === true,
          isSuperAdmin,
        }];
      });
      return { staff: staff.sort((a, b) => a.name.localeCompare(b.name)) };
    } catch (error) {
      if (error instanceof HttpsError) throw error;
      console.error("getStaff failed", { code: error.code, message: error.message, stack: error.stack });
      throw new HttpsError("internal", "Unable to load staff. Check the Cloud Functions logs.");
    }
  }
);

/* ==================================
   FIND MANAGEABLE STAFF
================================== */

async function getManageableStaff(
  admin,
  uid
) {
  if (typeof uid !== "string" || !uid || uid.length > 128 || uid.includes("/")) {
    throw new HttpsError(
      "invalid-argument",
      "Staff ID required."
    );
  }

  const ref = db.collection("users").doc(uid);
  const snapshot = await ref.get();
  const staff = snapshot.data();

  if (
    !snapshot.exists ||
    staff.restaurantId !== admin.restaurantId ||
    staff.isSuperAdmin === true ||
    !allowedRoles.includes(staff.role) ||
    (staff.role === "admin" && admin.isSuperAdmin !== true) ||
    uid === admin.uid
  ) {
    throw new HttpsError(
      "permission-denied",
      "This account cannot be modified."
    );
  }

  return { ref, staff };
}

/* ==================================
   UPDATE STAFF INFORMATION
================================== */

exports.updateStaff = onCall(
  options,
  async (request) => {
    const admin =
      await verifyStaffManager(request);

    const {
      uid,
      name,
      contact,
      role,
    } = request.data || {};

    const { ref, staff } =
      await getManageableStaff(admin, uid);

    const updatedName =
      String(name || "").trim();

    const updatedContact =
      String(contact || "").trim();

    if (
      !updatedName ||
      updatedName.length > 100 ||
      updatedContact.length > 30
    ) {
      throw new HttpsError(
        "invalid-argument",
        "Invalid staff details."
      );
    }

    if (role !== undefined && role !== staff.role) {
      throw new HttpsError(
        "failed-precondition",
        "Existing staff roles are fixed."
      );
    }

    await ref.update({
      name: updatedName,
      contact: updatedContact,

      updatedAt:
        FieldValue.serverTimestamp(),
    });

    await writeStaffAudit(admin, "update", uid);
    return { success: true };
  }
);

/* ==================================
   ENABLE / DISABLE STAFF
================================== */

exports.setStaffStatus = onCall(
  options,
  async (request) => {
    const admin =
      await verifyStaffManager(request);

    const { uid, active } =
      request.data || {};

    if (typeof active !== "boolean") {
      throw new HttpsError(
        "invalid-argument",
        "Invalid account status."
      );
    }

    const { ref } =
      await getManageableStaff(admin, uid);

    if (!active) {
      // Deny database access first.
      await ref.update({
        active: false,
        updatedAt:
          FieldValue.serverTimestamp(),
      });

      await auth.updateUser(uid, {
        disabled: true,
      });

      await auth.revokeRefreshTokens(uid);

    } else {
      await auth.updateUser(uid, {
        disabled: false,
      });

      await ref.update({
        active: true,
        updatedAt:
          FieldValue.serverTimestamp(),
      });
    }

    await writeStaffAudit(admin, active ? "enable" : "disable", uid);
    return { success: true };
  }
);

/* ==================================
   RESET STAFF PIN
================================== */

exports.resetStaffPin = onCall(
  options,
  async (request) => {
    const admin =
      await verifyStaffManager(request);

    const { uid, pin } =
      request.data || {};

    const { staff } =
      await getManageableStaff(admin, uid);

    const newPin = typeof pin === "string" ? pin : "";

    if (
      !/^\d{6,12}$/.test(newPin) ||
      (
        staff.role === "admin" &&
        newPin.length < 8
      )
    ) {
      throw new HttpsError(
        "invalid-argument",
        "Invalid PIN."
      );
    }

    await auth.updateUser(uid, {
      password: newPin,
    });

    await auth.revokeRefreshTokens(uid);

    await writeStaffAudit(admin, "reset-pin", uid);
    return { success: true };
  }
);

/* ==================================
   CREATE RESTAURANT ORDER
================================== */

async function priceOrderItems(transaction, restaurantRef, items) {
  let subtotalCents = 0;

  const validatedItems = [];

  const productIds = [...new Set(items.map(({ productId }) => productId))];
  const categories = new Map();

  const snapshots = await Promise.all(productIds.map((productId) =>
    transaction.get(restaurantRef.collection("products").doc(productId)),
  ));
  const productRows = new Map();
  for (const snapshot of snapshots) {
    const product = snapshot.data();
    if (
      !snapshot.exists ||
      product.archived === true || product.active === false ||
      product.available !== true ||
      typeof product.categoryId !== "string" ||
      !/^[^/]+$/.test(product.categoryId)
    ) {
      throw new HttpsError(
        "failed-precondition",
        "A selected product is unavailable."
      );
    }

    productRows.set(snapshot.id, product);
  }

  for (const { categoryId } of productRows.values()) {
    if (!categories.has(categoryId)) {
      categories.set(categoryId, restaurantRef.collection("categories").doc(categoryId));
    }
  }
  const categoryRows = new Map((await Promise.all([...categories.values()].map(async (ref) => {
    const snapshot = await transaction.get(ref);
    return [ref.id, snapshot.data()];
  }))));

  for (const item of items) {
    const product = productRows.get(item.productId);
    const category = categoryRows.get(product.categoryId);
    if (
      category?.active !== true || category.archived === true
    ) {
      throw new HttpsError(
        "failed-precondition",
        `${product.name} is unavailable.`
      );
    }

    const variant = Array.isArray(product.variants) && product.variants.find(
      (v) => v && v.enabled !== false &&
        (v.id ?? v.name?.toLowerCase()) === item.variantId,
    );

    const priceCents = Math.round(
      Number(variant?.price) * 100
    );

    if (
      !variant ||
      !Number.isSafeInteger(priceCents) ||
      typeof variant.price !== "number" ||
      priceCents < 0 ||
      priceCents > 100000000
    ) {
      throw new HttpsError(
        "failed-precondition",
        "Invalid portion or price."
      );
    }

    // Never trust prices from the client.
    // Reject outdated menu prices.

    if (
      !Number.isFinite(item.unitPrice) ||
      Math.round(item.unitPrice * 100) !==
        priceCents
    ) {
      throw new HttpsError(
        "failed-precondition",
        `${product.name} price has changed. Refresh the item.`
      );
    }

    const lineTotalCents =
      priceCents * item.quantity;

    subtotalCents += lineTotalCents;

    validatedItems.push({
      productId: item.productId,
      productName: product.name,
      variantId: item.variantId,
      variantName: variant.name,
      unitPrice: priceCents / 100,
      quantity: item.quantity,
      lineTotal: lineTotalCents / 100,
    });
  }

  return { validatedItems, subtotalCents };
}

function validateOrderLines(items, targetId) {
  for (const item of items) {
    if (
      !item ||
      typeof item.productId !== "string" ||
      !/^[a-zA-Z0-9_-]{1,100}$/.test(item.productId) ||
      typeof item.variantId !== "string" ||
      !["normal", "medium", "large"].includes(
        item.variantId
      ) ||
      !Number.isInteger(item.quantity) ||
      item.quantity < 1 ||
      item.quantity > 99 ||
      typeof item.unitPrice !== "number" ||
      !Number.isFinite(item.unitPrice) ||
      item.unitPrice < 0 || item.unitPrice > 1000000
    ) {
      throw new HttpsError(
        "invalid-argument",
        "Invalid order item."
      );
    }
  }

  const lineKeys = new Set(items.map(({ productId, variantId }) => `${productId}:${variantId}`));
  if (lineKeys.size !== items.length) {
    throw new HttpsError("invalid-argument", "Duplicate order item.");
  }
  const lines = items.map(({ productId, variantId, quantity, unitPrice }) =>
    [productId, variantId, quantity, Math.round(unitPrice * 100)],
  ).sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));
  return createHash("sha256").update(JSON.stringify([targetId, lines])).digest("hex");

}

exports.createOrder = onCall(
  options,
  async (request) => {
    if (!request.auth) {
      throw new HttpsError(
        "unauthenticated",
        "Please sign in."
      );
    }

    const {
      requestId,
      tableId,
      items,
    } = request.data || {};

    if (
      typeof requestId !== "string" ||
      !/^[a-zA-Z0-9_-]{16,80}$/.test(requestId) ||
      typeof tableId !== "string" ||
      !/^(takeaway|table_(0[1-9]|[1-9][0-9]|100))$/.test(
        tableId
      ) ||
      !Array.isArray(items) ||
      items.length === 0 ||
      items.length > 100
    ) {
      throw new HttpsError(
        "invalid-argument",
        "Invalid order details."
      );
    }

    const uid = request.auth.uid;
    const requestHash = validateOrderLines(items, tableId);

    return db.runTransaction(
      async (transaction) => {
        const profile = await getOrderOperator(transaction, request, ["admin", "cashier"]);

        const restaurantId =
          profile.restaurantId;

        const restaurantRef = db
          .collection("restaurants")
          .doc(restaurantId);

        const orderRef = restaurantRef
          .collection("orders")
          .doc(requestId);

        const existingOrder =
          await transaction.get(orderRef);

        if (existingOrder.exists) {
          const order =
            existingOrder.data();

          if (order.createdBy !== uid || order.requestHash !== requestHash) {
            throw new HttpsError(
              "already-exists",
              "Order ID already exists."
            );
          }

          return {
            success: true,
            orderId: orderRef.id,
            orderNumber: order.orderNumber,
            total: order.total,
          };
        }

        const settingsSnapshot =
          await transaction.get(
            restaurantRef
              .collection("settings")
              .doc("general")
          );

        if (
          !settingsSnapshot.exists ||
          settingsSnapshot.data().initialized !== true
        ) {
          throw new HttpsError(
            "failed-precondition",
            "Initialize restaurant database first."
          );
        }

        const settings =
          settingsSnapshot.data();

        if (
          settings.taxEnabled ||
          settings.serviceChargeEnabled
        ) {
          throw new HttpsError(
            "failed-precondition",
            "Tax and service charges are not supported yet."
          );
        }

        const takeaway =
          tableId === "takeaway";

        let tableRef = null;
        let tableName = "Takeaway";

        if (!takeaway) {
          tableRef = restaurantRef
            .collection("tables")
            .doc(tableId);

          const tableSnapshot =
            await transaction.get(tableRef);

          const table =
            tableSnapshot.data();

          if (
            !tableSnapshot.exists ||
            table.active !== true ||
            table.status !== "available" ||
            table.activeOrderId
          ) {
            throw new HttpsError(
              "failed-precondition",
              "This table is disabled or unavailable."
            );
          }

          tableName = table.name;
        }

        const { validatedItems, subtotalCents } = await priceOrderItems(transaction, restaurantRef, items);

        const total = subtotalCents / 100;

        const orderNumber =
          `RAJ-${createHash("sha256").update(requestId).digest("hex").slice(0, 12).toUpperCase()}`;
        const ticketRef = restaurantRef.collection("kitchenTickets").doc(orderRef.id);
        const stock = await prepareInventoryDeduction(transaction, restaurantRef, validatedItems, ticketRef.id, profile);
        const ticket = {
          orderId: orderRef.id,
          orderNumber,
          ticketNumber: 1,
          restaurantId,
          orderType: takeaway ? "takeaway" : "dine_in",
          tableId: takeaway ? null : tableId,
          tableName,
          items: validatedItems,
          status: "pending",
          cashierName: profile.name || profile.username,
          createdBy: uid,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        };

        transaction.create(orderRef, {
          orderNumber,
          requestHash,

          restaurantId,

          orderType: takeaway
            ? "takeaway"
            : "dine_in",

          tableId: takeaway
            ? null
            : tableId,

          tableName,

          items: validatedItems.map((item) => ({ ...item, ticketId: ticketRef.id })),
          ticketCount: 1,
          schemaVersion: 2,

          subtotal: total,

          tax: 0,

          serviceCharge: 0,

          total,

          currency: "LKR",

          status: "pending",

          paymentStatus: "unpaid",

          createdBy: uid,

          cashierName: profile.name || profile.username,

          createdAt:
            FieldValue.serverTimestamp(),

          updatedAt:
            FieldValue.serverTimestamp(),
        });

        transaction.create(ticketRef, ticket);
        applyInventoryDeduction(transaction, stock);

        if (tableRef) {
          transaction.update(tableRef, {
            status: "occupied",

            activeOrderId: orderRef.id,

            updatedAt:
              FieldValue.serverTimestamp(),
          });
        }

        return {
          success: true,
          orderId: orderRef.id,
          orderNumber,
          total,
        };
      }
    );
  }
);

async function getOrderOperator(
  transaction,
  request,
  roles
) {
  if (!request.auth) {
    throw new HttpsError(
      "unauthenticated",
      "Please sign in."
    );
  }

  const uid = request.auth.uid;

  const snapshot = await transaction.get(
    db.collection("users").doc(uid)
  );

  const profile = snapshot.data();

  if (
    !snapshot.exists ||
    profile.active !== true ||
    !roles.includes(profile.role) ||
    (request.data?.expectedUserId !== undefined && request.data.expectedUserId !== uid) ||
    (request.data?.expectedRestaurantId !== undefined && request.data.expectedRestaurantId !== profile.restaurantId) ||
    typeof profile.restaurantId !== "string" ||
    !profile.restaurantId.trim() || profile.restaurantId.includes("/") ||
    typeof profile.username !== "string" ||
    !/^[a-z0-9._-]{3,30}$/.test(profile.username) ||
    request.auth.token.firebase?.sign_in_provider !== "password" ||
    request.auth.token.email !==
      `${profile.username}@neezpos.example`
  ) {
    throw new HttpsError(
      "permission-denied",
      "You do not have permission."
    );
  }

  return {
    ...profile,
    uid,
  };
}

function validateOrderId(value) {
  if (
    typeof value !== "string" ||
    !/^[a-zA-Z0-9_-]{16,80}$/.test(value)
  ) {
    throw new HttpsError(
      "invalid-argument",
      "Invalid order ID."
    );
  }
}

exports.cancelUnpaidOrder = onCall(options, async (request) => {
  const { orderId, reason } = request.data ?? {};
  validateOrderId(orderId);
  const note = typeof reason === "string" ? reason.trim() : "";
  if (!note || note.length > 500) {
    throw new HttpsError("invalid-argument", "Enter a cancellation reason of up to 500 characters.");
  }

  return db.runTransaction(async (transaction) => {
    const staff = await getOrderOperator(transaction, request, ["admin", "cashier"]);
    const restaurant = db.collection("restaurants").doc(staff.restaurantId);
    const orderRef = restaurant.collection("orders").doc(orderId);
    const order = (await transaction.get(orderRef)).data();
    if (order?.status === "cancelled") return { alreadyCancelled: true };
    if (order?.paymentStatus !== "unpaid" || !["pending", "preparing", "ready", "served"].includes(order.status)) {
      throw new HttpsError("failed-precondition", "Only active unpaid orders can be cancelled.");
    }
    const payment = await transaction.get(restaurant.collection("payments").doc(orderId));
    if (payment.exists) throw new HttpsError("failed-precondition", "This order already has a payment.");

    const tickets = await transaction.get(restaurant.collection("kitchenTickets").where("orderId", "==", orderId));
    if (!tickets.size || tickets.size !== order.ticketCount) {
      throw new HttpsError("failed-precondition", "The order's kitchen tickets need review before cancellation.");
    }
    const tableRef = order.tableId ? restaurant.collection("tables").doc(order.tableId) : null;
    const table = tableRef ? (await transaction.get(tableRef)).data() : null;
    if (tableRef && (table?.status !== "occupied" || table.activeOrderId !== orderId)) {
      throw new HttpsError("failed-precondition", "The table assignment changed. Reload the order.");
    }

    const movements = restaurant.collection("variantStockMovements");
    const saleSnapshots = await transaction.getAll(...tickets.docs.map((ticket) => movements.doc(`sale_${ticket.id}`)));
    const totals = new Map();
    for (const snapshot of saleSnapshots) {
      if (!snapshot.exists) continue;
      const sale = snapshot.data();
      if (sale.type !== "sale" || !Number.isSafeInteger(sale.delta) || sale.delta >= 0 ||
          sale.stockId !== `${sale.productId}:${sale.variantId}`) {
        throw new HttpsError("failed-precondition", "A stock deduction needs review before cancellation.");
      }
      const current = totals.get(sale.stockId);
      totals.set(sale.stockId, { sale, quantity: (current?.quantity ?? 0) - sale.delta });
    }
    const stockSnapshots = totals.size ? await transaction.getAll(...Array.from(totals.keys(), (id) =>
      restaurant.collection("variantStocks").doc(id))) : [];

    // Legacy callable orders recorded ingredient movements instead of variant sales.
    const ingredientMovements = restaurant.collection("stockMovements");
    const ingredientTotals = new Map();
    if (!order.requestFingerprint) {
      const ticketIds = tickets.docs.map((ticket) => ticket.id);
      for (let offset = 0; offset < ticketIds.length; offset += 30) {
        const sales = await transaction.get(ingredientMovements.where("reference", "in", ticketIds.slice(offset, offset + 30)));
        for (const snapshot of sales.docs) {
          const sale = snapshot.data();
          if (sale.type !== "sale") continue;
          validateStockQuantity(-sale.quantity);
          ingredientTotals.set(sale.ingredientId, (ingredientTotals.get(sale.ingredientId) ?? 0) - sale.quantity);
        }
      }
    }
    const ingredients = ingredientTotals.size ? await transaction.getAll(...Array.from(ingredientTotals.keys(), (id) =>
      restaurant.collection("inventory").doc(id))) : [];

    if (1 + tickets.size + Number(Boolean(tableRef)) + 2 * (stockSnapshots.length + ingredients.length) > 500) {
      throw new HttpsError("failed-precondition", "This order is too large for a single inventory reversal.");
    }
    const now = FieldValue.serverTimestamp();
    for (const snapshot of stockSnapshots) {
      const { sale, quantity: delta } = totals.get(snapshot.id);
      const previous = snapshot.data()?.quantity;
      const quantity = previous + delta;
      if (!Number.isSafeInteger(previous) || previous < 0 || quantity > 100000000) {
        throw new HttpsError("failed-precondition", "A stock balance needs review before cancellation.");
      }
      const movement = movements.doc();
      transaction.update(snapshot.ref, { quantity, movementId: movement.id, updatedAt: now });
      transaction.create(movement, {
        type: "cancellation", orderId, stockId: snapshot.id, productId: sale.productId,
        variantId: sale.variantId, productName: sale.productName, variantName: sale.variantName,
        variantIndex: sale.variantIndex, previous, quantity, delta, reason: note, uid: staff.uid, createdAt: now,
      });
    }
    for (const snapshot of ingredients) {
      const delta = ingredientTotals.get(snapshot.id);
      const ingredient = snapshot.data();
      const previous = ingredient?.quantity;
      validateStockQuantity(previous);
      validateStockQuantity(previous + delta);
      transaction.update(snapshot.ref, { quantity: previous + delta, updatedAt: now });
      transaction.create(ingredientMovements.doc(), {
        type: "cancellation", ingredientId: snapshot.id, ingredientName: ingredient.name, unit: ingredient.unit,
        quantity: delta, previousStock: previous, newStock: previous + delta, reference: orderId,
        reason: note, createdBy: staff.uid, staffName: staff.name || staff.username, createdAt: now,
      });
    }
    for (const ticket of tickets.docs) transaction.update(ticket.ref, { status: "cancelled", updatedAt: now, updatedBy: staff.uid });
    if (tableRef) transaction.update(tableRef, { status: "available", activeOrderId: null, updatedAt: now });
    transaction.update(orderRef, { status: "cancelled", cancellationReason: note, cancelledAt: now, cancelledBy: staff.uid, updatedAt: now });
    return { alreadyCancelled: false };
  });
});

function getCombinedOrderStatus(tickets) {
  if (
    tickets.every(
      (ticket) => ticket.status === "served"
    )
  ) {
    return "served";
  }

  if (
    tickets.every(
      (ticket) =>
        ["ready", "served"].includes(
          ticket.status
        )
    )
  ) {
    return "ready";
  }

  if (
    tickets.every(
      (ticket) => ticket.status === "pending"
    )
  ) {
    return "pending";
  }

  return "preparing";
}

exports.addOrderItems = onCall(
  options,
  async (request) => {
    const {
      orderId,
      requestId,
      items,
    } = request.data || {};

    validateOrderId(orderId);
    validateOrderId(requestId);

    if (
      !Array.isArray(items) ||
      items.length === 0 ||
      items.length > 50
    ) {
      throw new HttpsError(
        "invalid-argument",
        "Invalid order items."
      );
    }
    const requestHash = validateOrderLines(items, orderId);

    return db.runTransaction(
      async (transaction) => {
        const operator =
          await getOrderOperator(
            transaction,
            request,
            ["admin", "cashier"]
          );

        const restaurantRef = db
          .collection("restaurants")
          .doc(operator.restaurantId);

        const orderRef = restaurantRef
          .collection("orders")
          .doc(orderId);

        const ticketRef = restaurantRef
          .collection("kitchenTickets")
          .doc(requestId);

        const orderSnapshot =
          await transaction.get(orderRef);

        const ticketSnapshot =
          await transaction.get(ticketRef);

        if (!orderSnapshot.exists) {
          throw new HttpsError(
            "not-found",
            "Order not found."
          );
        }

        const order = orderSnapshot.data();

        // Prevent duplicate additional tickets.

        if (ticketSnapshot.exists) {
          const existing =
            ticketSnapshot.data();

          if (
            existing.orderId !== orderId ||
            existing.createdBy !== operator.uid ||
            existing.requestHash !== requestHash
          ) {
            throw new HttpsError(
              "already-exists",
              "Ticket ID already exists."
            );
          }

          return {
            success: true,
            ticketId: ticketRef.id,
            total: order.total,
          };
        }

        if (
          order.paymentStatus !== "unpaid" ||
          ["completed", "cancelled"].includes(
            order.status
          )
        ) {
          throw new HttpsError(
            "failed-precondition",
            "This order is closed."
          );
        }

        if (order.schemaVersion !== 2) {
          throw new HttpsError(
            "failed-precondition",
            "Migrate the existing order first."
          );
        }

        if (order.orderType !== "dine_in" || !order.tableId) {
          throw new HttpsError("failed-precondition", "Only open dining bills accept additional food.");
        }
        {
          const tableSnapshot =
            await transaction.get(
              restaurantRef
                .collection("tables")
                .doc(order.tableId)
            );

          if (
            !tableSnapshot.exists || tableSnapshot.data().status !== "occupied" ||
            tableSnapshot.data().activeOrderId !==
              orderId
          ) {
            throw new HttpsError(
              "failed-precondition",
              "Table order has changed."
            );
          }
        }

        if (
          order.items.length + items.length > 200 ||
          order.ticketCount >= 100
        ) {
          throw new HttpsError(
            "failed-precondition",
            "Order item or ticket limit reached."
          );
        }

        const { validatedItems: pricedItems, subtotalCents: additionalCents } =
          await priceOrderItems(transaction, restaurantRef, items);
        const validatedItems = pricedItems.map((item) => ({ ...item, ticketId: ticketRef.id }));
        const stock = await prepareInventoryDeduction(transaction, restaurantRef, validatedItems, ticketRef.id, operator);

        const ticketNumber =
          order.ticketCount + 1;

        const newSubtotal =
          (
            Math.round(order.subtotal * 100) +
            additionalCents
          ) / 100;

        const newTotal =
          (
            Math.round(order.total * 100) +
            additionalCents
          ) / 100;

        transaction.create(ticketRef, {
          orderId,
          requestHash,
          orderNumber: order.orderNumber,
          ticketNumber,

          restaurantId:
            operator.restaurantId,

          orderType: order.orderType,
          tableId: order.tableId,
          tableName: order.tableName,

          items: validatedItems,

          status: "pending",

          cashierName: operator.name || operator.username,
          createdBy: operator.uid,

          createdAt:
            FieldValue.serverTimestamp(),

          updatedAt:
            FieldValue.serverTimestamp(),
        });
        applyInventoryDeduction(transaction, stock);

        transaction.update(orderRef, {
          items: [
            ...order.items,
            ...validatedItems,
          ],

          subtotal: newSubtotal,
          total: newTotal,

          ticketCount: ticketNumber,

          status:
            order.status === "pending"
              ? "pending"
              : "preparing",

          updatedAt:
            FieldValue.serverTimestamp(),
        });

        return {
          success: true,
          ticketId: ticketRef.id,
          total: newTotal,
        };
      }
    );
  }
);

exports.updateKitchenOrderStatus = onCall(
  options,
  async (request) => {
    const { orderId: ticketId, status } =
      request.data || {};

    validateOrderId(ticketId);

    if (
      !["preparing", "ready", "served"].includes(
        status
      )
    ) {
      throw new HttpsError(
        "invalid-argument",
        "Invalid ticket status."
      );
    }

    return db.runTransaction(
      async (transaction) => {
        const allowedRoles =
          status === "served"
            ? ["admin", "cashier"]
            : ["admin", "kitchen"];

        const operator =
          await getOrderOperator(
            transaction,
            request,
            allowedRoles
          );

        const restaurantRef = db
          .collection("restaurants")
          .doc(operator.restaurantId);

        const ticketsRef =
          restaurantRef.collection(
            "kitchenTickets"
          );

        const ticketRef =
          ticketsRef.doc(ticketId);

        const ticketSnapshot =
          await transaction.get(ticketRef);

        if (!ticketSnapshot.exists) {
          throw new HttpsError(
            "not-found",
            "Kitchen ticket not found."
          );
        }

        const ticket =
          ticketSnapshot.data();

        const orderRef = restaurantRef
          .collection("orders")
          .doc(ticket.orderId);

        const orderSnapshot =
          await transaction.get(orderRef);

        if (
          !orderSnapshot.exists ||
          ["completed", "cancelled"].includes(orderSnapshot.data().status) ||
          orderSnapshot.data().paymentStatus !==
            "unpaid"
        ) {
          throw new HttpsError(
            "failed-precondition",
            "This order is closed."
          );
        }

        if (ticket.status === status) {
          return {
            success: true,
            ticketId,
            status,
          };
        }

        const transitions = {
          pending: "preparing",
          preparing: "ready",
          ready: "served",
        };

        if (
          transitions[ticket.status] !== status
        ) {
          throw new HttpsError(
            "failed-precondition",
            "Invalid status transition."
          );
        }

        const allTickets =
          await transaction.get(
            ticketsRef.where(
              "orderId",
              "==",
              ticket.orderId
            )
          );

        const nextTickets =
          allTickets.docs.map((document) => ({
            ...document.data(),

            status:
              document.id === ticketId
                ? status
                : document.data().status,
          }));

        const updates = {
          status,

          updatedAt:
            FieldValue.serverTimestamp(),

          updatedBy: operator.uid,
        };

        if (status === "preparing") {
          updates.preparingAt =
            FieldValue.serverTimestamp();

          updates.preparedBy =
            operator.uid;

          updates.kitchenStaffName =
            operator.name || operator.username;
        }

        if (status === "ready") {
          updates.readyAt =
            FieldValue.serverTimestamp();

          updates.readyBy =
            operator.uid;

          updates.kitchenStaffName =
            operator.name || operator.username;
        }

        if (status === "served") {
          updates.servedAt =
            FieldValue.serverTimestamp();

          updates.servedBy =
            operator.uid;
        }

        transaction.update(
          ticketRef,
          updates
        );

        transaction.update(orderRef, {
          status:
            getCombinedOrderStatus(
              nextTickets
            ),

          updatedAt:
            FieldValue.serverTimestamp(),
        });

        return {
          success: true,
          ticketId,
          status,
        };
      }
    );
  }
);

exports.migrateOrderTickets = onCall(
  options,
  async (request) => {
    const admin =
      await verifySuperAdmin(request);

    const restaurantRef = db
      .collection("restaurants")
      .doc(admin.restaurantId);

    const snapshot = await restaurantRef
      .collection("orders")
      .get();

    let migrated = 0;

    for (const document of snapshot.docs) {
      const changed = await db.runTransaction(
        async (transaction) => {
          const current =
            await transaction.get(
              document.ref
            );

          if (!current.exists) {
            return false;
          }

          const order = current.data();

          if (order.schemaVersion === 2) {
            return false;
          }

          const ticketRef = restaurantRef
            .collection("kitchenTickets")
            .doc(current.id);

          const existingTicket =
            await transaction.get(ticketRef);

          if (existingTicket.exists) {
            throw new HttpsError(
              "failed-precondition",
              "Existing ticket requires review."
            );
          }

          const status =
            order.status === "completed"
              ? "served"
              : order.status;

          transaction.create(ticketRef, {
            orderId: current.id,
            orderNumber: order.orderNumber,
            ticketNumber: 1,

            restaurantId:
              admin.restaurantId,

            tableId: order.tableId || null,
            tableName: order.tableName,
            orderType: order.orderType,

            items: order.items || [],

            status,

            cashierName:
              order.cashierName || "",

            createdBy:
              order.createdBy || admin.uid,

            createdAt:
              order.createdAt ||
              FieldValue.serverTimestamp(),

            ...(order.preparingAt && { preparingAt: order.preparingAt }),

            ...(["ready", "served"].includes(status) && {
              readyAt: order.readyAt || order.updatedAt || order.createdAt || FieldValue.serverTimestamp(),
            }),
            ...(order.preparedBy && { preparedBy: order.preparedBy }),
            ...(order.readyBy && { readyBy: order.readyBy }),
            ...(order.servedAt && { servedAt: order.servedAt }),
            ...(order.servedBy && { servedBy: order.servedBy }),

            kitchenStaffName:
              order.kitchenStaffName || "",

            updatedAt:
              FieldValue.serverTimestamp(),
          });

          transaction.update(current.ref, {
            items: (order.items || []).map(
              (item) => ({
                ...item,
                ticketId: ticketRef.id,
              })
            ),

            ticketCount: 1,
            schemaVersion: 2,
          });

          return true;
        }
      );

      if (changed) migrated++;
    }

    return {
      success: true,
      migrated,
    };
  }
);

/* ==================================
   BILLING AND PAYMENT SYSTEM
================================== */

function paymentCents(value) {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < 0
  ) {
    throw new HttpsError(
      "invalid-argument",
      "Invalid payment amount."
    );
  }

  const cents = Math.round(value * 100);

  if (!Number.isSafeInteger(cents)) {
    throw new HttpsError(
      "invalid-argument",
      "Invalid payment amount."
    );
  }

  return cents;
}

exports.completePayment = onCall(
  options,
  async (request) => {
    const {
      orderId,
      paymentMethod,
      amountReceived,
      discountType = "none",
      discountValue = 0,
      reference = "",
      expectedTotal,
      expectedTicketCount,
    } = request.data || {};

    validateOrderId(orderId);
    if (!Number.isInteger(expectedTicketCount) || expectedTicketCount < 1 || expectedTicketCount > 100) {
      throw new HttpsError("invalid-argument", "Invalid bill revision.");
    }

    if (
      !["cash", "card", "transfer"].includes(
        paymentMethod
      )
    ) {
      throw new HttpsError(
        "invalid-argument",
        "Invalid payment method."
      );
    }

    if (
      !["none", "fixed", "percentage"].includes(
        discountType
      )
    ) {
      throw new HttpsError(
        "invalid-argument",
        "Invalid discount type."
      );
    }

    if (
      typeof reference !== "string" ||
      reference.length > 100
    ) {
      throw new HttpsError(
        "invalid-argument",
        "Invalid transaction reference."
      );
    }

    const receivedCents =
      paymentCents(amountReceived);

    const expectedTotalCents =
      paymentCents(expectedTotal);

    const discountValueCents =
      paymentCents(discountValue);

    const cleanReference = reference.trim();

    if (
      paymentMethod !== "cash" &&
      !cleanReference
    ) {
      throw new HttpsError(
        "invalid-argument",
        "Transaction reference is required."
      );
    }

    return db.runTransaction(
      async (transaction) => {
        const operator =
          await getOrderOperator(
            transaction,
            request,
            ["admin", "cashier"]
          );

        const restaurantRef = db
          .collection("restaurants")
          .doc(operator.restaurantId);

        const orderRef = restaurantRef
          .collection("orders")
          .doc(orderId);

        const paymentRef = restaurantRef
          .collection("payments")
          .doc(orderId);

        const orderSnapshot =
          await transaction.get(orderRef);

        const paymentSnapshot =
          await transaction.get(paymentRef);

        if (!orderSnapshot.exists) {
          throw new HttpsError(
            "not-found",
            "Order not found."
          );
        }

        const order = orderSnapshot.data();

        // Prevent duplicate payment records.

        if (paymentSnapshot.exists) {
          const previous =
            paymentSnapshot.data();

          if (
            order.paymentStatus !== "paid" ||
            order.status !== "completed"
          ) {
            throw new HttpsError(
              "failed-precondition",
              "Payment record requires administrator review."
            );
          }

          return {
            success: true,
            alreadyPaid: true,
            paymentId: paymentRef.id,
            receiptNumber:
              previous.receiptNumber,
            total: previous.total,
            changeAmount:
              previous.changeAmount,
            amountReceived: previous.amountReceived,
            tableReleased: Boolean(previous.tableId),
            paymentMethod:
              previous.paymentMethod,
          };
        }

        if (
          order.paymentStatus !== "unpaid" ||
          order.status === "cancelled"
        ) {
          throw new HttpsError(
            "failed-precondition",
            "This order cannot be paid."
          );
        }

        if (order.schemaVersion !== 2) {
          throw new HttpsError(
            "failed-precondition",
            "Migrate the order before checkout."
          );
        }

        if (order.ticketCount !== expectedTicketCount) {
          throw new HttpsError("failed-precondition", "New items were added. Reopen checkout to review the bill.");
        }

        // Discounts are administrator-only.

        if (
          discountValueCents > 0 &&
          operator.role !== "admin"
        ) {
          throw new HttpsError(
            "permission-denied",
            "Administrator approval is required for discounts."
          );
        }

        // Verify kitchen tickets.

        const ticketsSnapshot =
          await transaction.get(
            restaurantRef
              .collection("kitchenTickets")
              .where("orderId", "==", orderId)
          );

        const tickets =
          ticketsSnapshot.docs.map(
            (document) => document.data()
          );

        if (
          tickets.length === 0 ||
          tickets.length !== order.ticketCount ||
          order.status !== "served" ||
          tickets.some(
            (ticket) =>
              ticket.status !== "served"
          )
        ) {
          throw new HttpsError(
            "failed-precondition",
            "All kitchen tickets must be served before payment."
          );
        }

        // Validate the associated table.

        let tableRef = null;

        if (order.orderType === "dine_in" && !order.tableId) {
          throw new HttpsError("failed-precondition", "Dining bill is missing its table.");
        }
        if (order.tableId) {
          tableRef = restaurantRef
            .collection("tables")
            .doc(order.tableId);

          const tableSnapshot =
            await transaction.get(tableRef);

          if (
            !tableSnapshot.exists ||
            tableSnapshot.data()
              .activeOrderId !== orderId ||
            tableSnapshot.data()
              .status !== "occupied"
          ) {
            throw new HttpsError(
              "failed-precondition",
              "The table order has changed."
            );
          }
        }

        // Verify the saved order prices.

        const subtotalCents =
          paymentCents(order.subtotal);

        const originalTotalCents =
          paymentCents(order.total);

        // This version does not support taxes
        // or service charges.

        if (
          subtotalCents !== originalTotalCents ||
          Number(order.tax || 0) !== 0 ||
          Number(order.serviceCharge || 0) !== 0
        ) {
          throw new HttpsError(
            "failed-precondition",
            "Tax and service charges are not supported yet."
          );
        }

        // Prevent checkout using a stale bill.

        if (
          originalTotalCents !==
          expectedTotalCents
        ) {
          throw new HttpsError(
            "failed-precondition",
            "The order total has changed. Review the updated bill."
          );
        }

        let discountCents = 0;

        if (discountType === "fixed") {
          discountCents =
            discountValueCents;
        }

        if (discountType === "percentage") {
          if (
            discountValueCents > 10000
          ) {
            throw new HttpsError(
              "invalid-argument",
              "Discount cannot exceed 100%."
            );
          }

          discountCents = Math.floor(originalTotalCents / 10000) * discountValueCents
            + Math.round((originalTotalCents % 10000) * discountValueCents / 10000);
        }

        if (
          discountCents >
          originalTotalCents
        ) {
          throw new HttpsError(
            "invalid-argument",
            "Discount exceeds the order total."
          );
        }

        const finalTotalCents =
          originalTotalCents -
          discountCents;

        if (
          finalTotalCents <= 0
        ) {
          throw new HttpsError(
            "failed-precondition",
            "Zero-value payments are not supported."
          );
        }

        let changeCents = 0;

        if (paymentMethod === "cash") {
          if (
            receivedCents < finalTotalCents
          ) {
            throw new HttpsError(
              "failed-precondition",
              "Insufficient cash received."
            );
          }

          changeCents =
            receivedCents -
            finalTotalCents;

        } else if (
          receivedCents !== finalTotalCents
        ) {
          throw new HttpsError(
            "failed-precondition",
            "Payment amount must match the bill."
          );
        }

        const receiptNumber = `RCT-${orderId}`;
        const businessDate = reportBusinessDate();
        const dailyRef = restaurantRef.collection("dailySales").doc(businessDate);
        const closing = await transaction.get(restaurantRef.collection("cashClosings").doc(businessDate));
        if (closing.exists) {
          throw new HttpsError("failed-precondition", "Today's business day has already been closed.");
        }

        const [branding, general] = await Promise.all([
          transaction.get(restaurantRef.collection("settings").doc("receipt")),
          transaction.get(restaurantRef.collection("settings").doc("general")),
        ]);
        const saved = branding.data() || {};
        const receiptSettings = {
          restaurantName: saved.restaurantName || general.data()?.restaurantName || "Rajainawa Restaurant",
          address: saved.address || "",
          phone: saved.phone || "",
          logoUrl: saved.logoUrl || "",
          showLogo: saved.showLogo === true,
          paperWidth: saved.paperWidth === 58 ? 58 : 80,
          footer: saved.footer ?? "Thank you for dining with us!",
        };
        if (!Array.isArray(order.items) || !order.items.length) {
          throw new HttpsError("failed-precondition", "The order has no receipt items.");
        }

        const total =
          finalTotalCents / 100;

        const paymentData = {
          receiptNumber,
          businessDate,
          items: order.items.map(({ productId, productName, variantId, variantName, quantity, unitPrice, lineTotal }) => ({
            productId, productName, variantId, variantName, quantity, unitPrice, lineTotal,
          })),
          receiptSettings,

          orderId,

          orderNumber: order.orderNumber,

          restaurantId:
            operator.restaurantId,

          tableId: order.tableId || null,

          tableName: order.tableName,

          orderType: order.orderType,

          subtotal:
            subtotalCents / 100,

          originalTotal:
            originalTotalCents / 100,

          discountType,

          discountValue:
            discountValueCents / 100,

          discountAmount:
            discountCents / 100,

          total,

          paymentMethod,

          amountReceived:
            receivedCents / 100,

          changeAmount:
            changeCents / 100,

          reference:
            paymentMethod === "cash"
              ? ""
              : cleanReference,

          currency: "LKR",

          status: "completed",

          cashierName: operator.name || operator.username,

          processedBy:
            operator.uid,

          discountApprovedBy:
            discountCents > 0
              ? operator.uid
              : null,

          createdAt:
            FieldValue.serverTimestamp(),
        };

        // Save payment record.

        transaction.create(
          paymentRef,
          paymentData
        );
        transaction.set(dailyRef, {
          businessDate,
          grossSalesCents: FieldValue.increment(originalTotalCents),
          discountCents: FieldValue.increment(discountCents),
          netSalesCents: FieldValue.increment(finalTotalCents),
          completedOrders: FieldValue.increment(1),
          paymentMethods: { [paymentMethod]: FieldValue.increment(finalTotalCents) },
          updatedAt: FieldValue.serverTimestamp(),
        }, { merge: true });

        // Complete the original customer bill.

        transaction.update(orderRef, {
          status: "completed",

          paymentStatus: "paid",

          paymentId: paymentRef.id,

          paymentMethod,

          receiptNumber,

          discountAmount:
            discountCents / 100,

          paidTotal: total,

          paidBy: operator.uid,

          paidAt:
            FieldValue.serverTimestamp(),

          completedAt:
            FieldValue.serverTimestamp(),

          updatedAt:
            FieldValue.serverTimestamp(),
        });

        // Release dining table.

        if (tableRef) {
          transaction.update(tableRef, {
            status: "available",

            activeOrderId: null,

            updatedAt:
              FieldValue.serverTimestamp(),
          });
        }

        return {
          success: true,

          alreadyPaid: false,

          paymentId: paymentRef.id,

          receiptNumber,

          total,

          changeAmount:
            changeCents / 100,
          amountReceived: receivedCents / 100,
          tableReleased: Boolean(tableRef),

          paymentMethod,
        };
      }
    );
  }
);

/* ==================================
   INVENTORY MANAGEMENT
================================== */

function validateInventoryId(id) {
  if (
    typeof id !== "string" ||
    !/^[a-zA-Z0-9_-]{1,100}$/.test(id)
  ) {
    throw new HttpsError(
      "invalid-argument",
      "Invalid inventory ID."
    );
  }
}

function validateStockQuantity(value) {
  if (
    !Number.isSafeInteger(value) ||
    value < 0 ||
    value > 1000000000
  ) {
    throw new HttpsError(
      "invalid-argument",
      "Invalid stock quantity."
    );
  }

  return value;
}

/* ==================================
   CREATE / EDIT INGREDIENT
================================== */

exports.saveIngredient = onCall(
  options,
  async (request) => {
    const data = request.data || {};

    const name = String(
      data.name || ""
    ).trim();

    const supplier = String(
      data.supplier || ""
    ).trim();

    const unit = data.unit;

    const minimumStock =
      validateStockQuantity(
        data.minimumStock
      );

    if (
      !name ||
      name.length > 100 ||
      supplier.length > 150 ||
      !["g", "ml", "pcs"].includes(unit)
    ) {
      throw new HttpsError(
        "invalid-argument",
        "Invalid ingredient details."
      );
    }

    const ingredientId =
      data.ingredientId || null;

    if (ingredientId) {
      validateInventoryId(ingredientId);
    }

    return db.runTransaction(
      async (transaction) => {
        const admin =
          await getOrderOperator(
            transaction,
            request,
            ["admin"]
          );

        const restaurantRef = db
          .collection("restaurants")
          .doc(admin.restaurantId);

        const inventoryRef =
          restaurantRef.collection("inventory");

        const ingredientRef = ingredientId
          ? inventoryRef.doc(ingredientId)
          : inventoryRef.doc();

        const snapshot =
          await transaction.get(ingredientRef);

        if (ingredientId) {
          if (!snapshot.exists) {
            throw new HttpsError(
              "not-found",
              "Ingredient not found."
            );
          }

          const previous = snapshot.data();

          if (previous.unit !== unit) {
            throw new HttpsError(
              "failed-precondition",
              "Ingredient measurement unit cannot be changed."
            );
          }

          transaction.update(ingredientRef, {
            name,
            supplier,
            minimumStock,

            updatedAt:
              FieldValue.serverTimestamp(),
          });

        } else {
          transaction.create(ingredientRef, {
            name,
            supplier,
            unit,
            minimumStock,

            quantity: 0,
            unitCost: 0,
            active: true,

            createdBy: admin.uid,

            createdAt:
              FieldValue.serverTimestamp(),

            updatedAt:
              FieldValue.serverTimestamp(),
          });
        }

        return {
          success: true,
          ingredientId: ingredientRef.id,
        };
      }
    );
  }
);

/* ==================================
   STOCK PURCHASES AND ADJUSTMENTS
================================== */

exports.adjustInventoryStock = onCall(
  options,
  async (request) => {
    const {
      ingredientId,
      requestId,
      type,
      quantity,
      purchaseCost = 0,
      reason = "",
    } = request.data || {};

    validateInventoryId(ingredientId);
    validateOrderId(requestId);
    validateStockQuantity(quantity);

    if (
      quantity === 0 ||
      !["purchase", "waste", "increase", "decrease"]
        .includes(type) ||
      typeof reason !== "string" ||
      reason.length > 300
    ) {
      throw new HttpsError(
        "invalid-argument",
        "Invalid stock adjustment."
      );
    }

    if (
      type !== "purchase" &&
      !reason.trim()
    ) {
      throw new HttpsError(
        "invalid-argument",
        "An adjustment reason is required."
      );
    }

    const costCents = paymentCents(
      purchaseCost
    );

    if (
      costCents > 100000000000 ||
      (type !== "purchase" && costCents !== 0)
    ) {
      throw new HttpsError(
        "invalid-argument",
        "Invalid purchase cost."
      );
    }

    return db.runTransaction(
      async (transaction) => {
        const admin =
          await getOrderOperator(
            transaction,
            request,
            ["admin"]
          );

        const restaurantRef = db
          .collection("restaurants")
          .doc(admin.restaurantId);

        const ingredientRef =
          restaurantRef
            .collection("inventory")
            .doc(ingredientId);

        const movementRef =
          restaurantRef
            .collection("stockMovements")
            .doc(`adjust_${requestId}`);

        const movementSnapshot =
          await transaction.get(movementRef);

        const ingredientSnapshot =
          await transaction.get(ingredientRef);

        if (movementSnapshot.exists) {
          const old = movementSnapshot.data();

          if (
            old.ingredientId !== ingredientId ||
            old.type !== type ||
            old.requestQuantity !== quantity ||
            old.purchaseCost !== costCents / 100 ||
            old.reason !== reason.trim() ||
            old.createdBy !== admin.uid
          ) {
            throw new HttpsError(
              "already-exists",
              "Request ID has different details."
            );
          }

          return {
            success: true,
            alreadySaved: true,
          };
        }

        if (!ingredientSnapshot.exists) {
          throw new HttpsError(
            "not-found",
            "Ingredient not found."
          );
        }

        const ingredient =
          ingredientSnapshot.data();

        if (ingredient.active !== true) {
          throw new HttpsError(
            "failed-precondition",
            "Ingredient is inactive."
          );
        }

        const previousStock =
          validateStockQuantity(
            ingredient.quantity
          );

        const incoming =
          ["purchase", "increase"].includes(type);

        const change =
          incoming ? quantity : -quantity;

        const newStock =
          previousStock + change;

        if (newStock < 0) {
          throw new HttpsError(
            "failed-precondition",
            "Insufficient ingredient stock."
          );
        }

        validateStockQuantity(newStock);

        let unitCost =
          ingredient.unitCost || 0;

        // Weighted average inventory cost.

        if (type === "purchase") {
          const previousValue =
            previousStock * unitCost;

          unitCost = (
            previousValue +
            costCents / 100
          ) / newStock;
        }

        transaction.update(ingredientRef, {
          quantity: newStock,
          unitCost,

          updatedAt:
            FieldValue.serverTimestamp(),
        });

        transaction.create(movementRef, {
          ingredientId,

          ingredientName:
            ingredient.name,

          unit: ingredient.unit,

          type,

          quantity: change,

          requestQuantity: quantity,

          previousStock,

          newStock,

          purchaseCost:
            costCents / 100,

          supplier:
            ingredient.supplier || "",

          reason: reason.trim(),

          reference: requestId,

          createdBy: admin.uid,

          staffName: admin.name || admin.username,

          createdAt:
            FieldValue.serverTimestamp(),
        });

        return {
          success: true,
          newStock,
        };
      }
    );
  }
);

/* ==================================
   PRODUCT INGREDIENT RECIPES
================================== */

exports.saveProductRecipe = onCall(
  options,
  async (request) => {
    const {
      productId,
      variants,
    } = request.data || {};

    validateInventoryId(productId);

    if (
      !variants ||
      typeof variants !== "object" ||
      Array.isArray(variants)
    ) {
      throw new HttpsError(
        "invalid-argument",
        "Invalid recipe."
      );
    }

    return db.runTransaction(
      async (transaction) => {
        const admin =
          await getOrderOperator(
            transaction,
            request,
            ["admin"]
          );

        const restaurantRef = db
          .collection("restaurants")
          .doc(admin.restaurantId);

        const productRef =
          restaurantRef
            .collection("products")
            .doc(productId);

        const productSnapshot =
          await transaction.get(productRef);

        if (!productSnapshot.exists) {
          throw new HttpsError(
            "not-found",
            "Product not found."
          );
        }

        const product =
          productSnapshot.data();

        const recipe = {};

        for (const [variantId, ingredients]
          of Object.entries(variants)) {

          if (
            !["normal", "medium", "large"].includes(variantId) ||
            !product.variants.some(
              (variant) =>
                (variant.id ?? variant.name?.toLowerCase()) === variantId
            ) ||
            !Array.isArray(ingredients) ||
            ingredients.length > 20
          ) {
            throw new HttpsError(
              "invalid-argument",
              "Invalid product portion recipe."
            );
          }

          const used = new Set();

          recipe[variantId] = [];

          for (const ingredient of ingredients) {
            if (!ingredient || typeof ingredient !== "object") {
              throw new HttpsError("invalid-argument", "Invalid recipe ingredient.");
            }
            validateInventoryId(
              ingredient.ingredientId
            );

            validateStockQuantity(
              ingredient.quantity
            );

            if (
              ingredient.quantity === 0 ||
              used.has(ingredient.ingredientId)
            ) {
              throw new HttpsError(
                "invalid-argument",
                "Invalid or duplicate recipe ingredient."
              );
            }

            used.add(
              ingredient.ingredientId
            );

            const snapshot =
              await transaction.get(
                restaurantRef
                  .collection("inventory")
                  .doc(
                    ingredient.ingredientId
                  )
              );

            if (
              !snapshot.exists ||
              snapshot.data().active !== true
            ) {
              throw new HttpsError(
                "failed-precondition",
                "Recipe ingredient is unavailable."
              );
            }

            recipe[variantId].push({
              ingredientId:
                ingredient.ingredientId,

              quantity:
                ingredient.quantity,
            });
          }
        }

        const recipeRef = restaurantRef
          .collection("recipes")
          .doc(productId);

        transaction.set(recipeRef, {
          productId,

          variants: recipe,

          updatedBy: admin.uid,

          updatedAt:
            FieldValue.serverTimestamp(),
        });

        return {
          success: true,
        };
      }
    );
  }
);

/* ==================================
   AUTOMATIC INVENTORY DEDUCTION
================================== */

async function prepareInventoryDeduction(
  transaction,
  restaurantRef,
  items,
  ticketId,
  operator
) {
  const recipeCache = new Map();

  const requirements = new Map();
  const products = [...new Set(items.map(({ productId }) => productId))];
  const recipes = await transaction.getAll(...products.map((productId) =>
    restaurantRef.collection("recipes").doc(productId)));
  for (const snapshot of recipes) recipeCache.set(snapshot.id, snapshot.data());

  // Calculate total required ingredients.

  for (const item of items) {
    const recipe =
      recipeCache.get(item.productId);

    const ingredients =
      recipe?.variants?.[item.variantId];

    // Products without recipes are
    // not inventory-tracked in this version.

    if (!ingredients?.length) {
      continue;
    }

    for (const ingredient of ingredients) {
      const required =
        ingredient.quantity *
        item.quantity;

      const current =
        requirements.get(
          ingredient.ingredientId
        ) || 0;

      requirements.set(
        ingredient.ingredientId,
        current + required
      );
    }
  }

  const deductions = [];
  if (requirements.size === 0) return deductions;
  if (requirements.size > 200) {
    throw new HttpsError("failed-precondition", "This ticket exceeds the tracked ingredient limit.");
  }
  const stocks = await transaction.getAll(...[...requirements.keys()].map((ingredientId) =>
    restaurantRef.collection("inventory").doc(ingredientId)));

  for (const snapshot of stocks) {
    const ingredientId = snapshot.id;
    const required = requirements.get(ingredientId);

    validateStockQuantity(required);

    const ingredientRef = snapshot.ref;

    if (!snapshot.exists) {
      throw new HttpsError(
        "failed-precondition",
        "A required ingredient no longer exists."
      );
    }

    const ingredient =
      snapshot.data();

    if (
      ingredient.active !== true ||
      !Number.isSafeInteger(ingredient.quantity) ||
      ingredient.quantity < required
    ) {
      throw new HttpsError(
        "failed-precondition",
        `Insufficient stock: ${ingredient.name}. Required ${required} ${ingredient.unit}, available ${ingredient.quantity} ${ingredient.unit}.`
      );
    }

    const movementRef =
      restaurantRef
        .collection("stockMovements")
        .doc(
        `sale_${createHash("sha256").update(JSON.stringify([ticketId, ingredientId])).digest("hex")}`
        );

    deductions.push({
      ingredientRef,
      movementRef,
      ingredientId,
      ingredient,
      required,
      ticketId,
      operator,
    });
  }

  return deductions;
}

function applyInventoryDeduction(
  transaction,
  deductions
) {
  for (const record of deductions) {
    const {
      ingredientRef,
      movementRef,
      ingredientId,
      ingredient,
      required,
      ticketId,
      operator,
    } = record;

    const newStock =
      ingredient.quantity - required;

    transaction.update(ingredientRef, {
      quantity: newStock,

      updatedAt:
        FieldValue.serverTimestamp(),
    });

    transaction.create(movementRef, {
      ingredientId,

      ingredientName:
        ingredient.name,

      unit: ingredient.unit,

      type: "sale",

      quantity: -required,

      previousStock:
        ingredient.quantity,

      newStock,

      unitCost:
        ingredient.unitCost || 0,

      consumptionCost:
        required *
        (ingredient.unitCost || 0),

      reference: ticketId,

      reason:
        "Automatic kitchen ticket consumption",

      createdBy: operator.uid,

      staffName: operator.name || operator.username,

      createdAt:
        FieldValue.serverTimestamp(),
    });
  }
}

/* ==================================
   FINANCIAL REPORTING
================================== */

function reportBusinessDate(date = new Date()) {
  const parts = new Intl.DateTimeFormat(
    "en-GB",
    {
      timeZone: "Asia/Colombo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }
  ).formatToParts(date);

  const values = Object.fromEntries(
    parts.map((p) => [p.type, p.value])
  );

  return `${values.year}-${values.month}-${values.day}`;
}

function validateBusinessDate(value) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value)
  ) {
    throw new HttpsError(
      "invalid-argument",
      "Invalid business date."
    );
  }

  const date = new Date(
    `${value}T12:00:00+05:30`
  );

  if (
    !Number.isFinite(date.getTime()) ||
    reportBusinessDate(date) !== value
  ) {
    throw new HttpsError(
      "invalid-argument",
      "Invalid calendar date."
    );
  }

  return value;
}

function businessDayBounds(dateKey) {
  const start = new Date(
    `${dateKey}T00:00:00+05:30`
  );

  const end = new Date(
    start.getTime() + 86400000
  );

  return { start, end };
}

exports.createExpense = onCall(
  options,
  async (request) => {
    const data = request.data || {};

    const {
      requestId,
      category,
      amount,
      paymentMethod,
      businessDate,
    } = data;

    validateOrderId(requestId);
    validateBusinessDate(businessDate);

    const title = String(
      data.title || ""
    ).trim();

    const notes = String(
      data.notes || ""
    ).trim();

    const cents = paymentCents(amount);

    const categories = [
      "electricity",
      "water",
      "gas",
      "salary",
      "rent",
      "transport",
      "maintenance",
      "cleaning",
      "other",
    ];

    if (
      !title ||
      title.length > 150 ||
      notes.length > 500 ||
      cents <= 0 ||
      cents > 100000000000 ||
      !categories.includes(category) ||
      !["cash", "card", "transfer"]
        .includes(paymentMethod) ||
      businessDate > reportBusinessDate()
    ) {
      throw new HttpsError(
        "invalid-argument",
        "Invalid expense information."
      );
    }

    return db.runTransaction(
      async (transaction) => {
        const admin = await getOrderOperator(
          transaction,
          request,
          ["admin"]
        );

        const restaurantRef = db
          .collection("restaurants")
          .doc(admin.restaurantId);

        const ref = restaurantRef
          .collection("expenses")
          .doc(requestId);

        const closingRef = restaurantRef
          .collection("cashClosings")
          .doc(businessDate);

        const existing =
          await transaction.get(ref);

        const closing =
          await transaction.get(closingRef);

        const expenseData = {
          title,
          category,
          amount: cents / 100,
          paymentMethod,
          businessDate,
          notes,
          createdBy: admin.uid,
        };

        if (existing.exists) {
          const old = existing.data();

          const matches = Object.entries(
            expenseData
          ).every(
            ([key, value]) => old[key] === value
          );

          if (!matches) {
            throw new HttpsError(
              "already-exists",
              "Expense request ID already used."
            );
          }

          return {
            success: true,
            expenseId: ref.id,
          };
        }

        if (closing.exists) {
          throw new HttpsError(
            "failed-precondition",
            "This business day has been closed."
          );
        }

        transaction.create(ref, {
          ...expenseData,

          staffName: admin.name || admin.username,

          status: "recorded",

          createdAt:
            FieldValue.serverTimestamp(),
        });

        return {
          success: true,
          expenseId: ref.id,
        };
      }
    );
  }
);

exports.closeCashDay = onCall(
  options,
  async (request) => {
    const {
      businessDate,
      openingCash,
      countedCash,
      otherCashOut = 0,
      notes = "",
    } = request.data || {};

    validateBusinessDate(businessDate);

    if (
      businessDate > reportBusinessDate() ||
      typeof notes !== "string" ||
      notes.length > 500
    ) {
      throw new HttpsError(
        "invalid-argument",
        "Invalid cash closing information."
      );
    }

    const legacyOpening = paymentCents(openingCash);
    const counted = paymentCents(countedCash);
    const otherOut = paymentCents(otherCashOut);

    const { start, end } =
      businessDayBounds(businessDate);

    return db.runTransaction(
      async (transaction) => {
        const admin = await getOrderOperator(
          transaction,
          request,
          ["admin"]
        );

        const restaurantRef = db
          .collection("restaurants")
          .doc(admin.restaurantId);

        const closingRef = restaurantRef
          .collection("cashClosings")
          .doc(businessDate);

        const previous =
          await transaction.get(closingRef);

        if (previous.exists) {
          return {
            success: true,
            alreadyClosed: true,
            ...previous.data(),
          };
        }

        const openingRecord = await transaction.get(restaurantRef.collection("cashOpenings").doc(businessDate));
        const opening = openingRecord.exists ? openingRecord.data().amountCents : legacyOpening;
        const paymentCollection = restaurantRef.collection("payments");
        const [currentPayments, historicalPayments, voids] = await Promise.all([
          transaction.get(paymentCollection.where("businessDate", "==", businessDate)),
          transaction.get(paymentCollection.where("createdAt", ">=", start).where("createdAt", "<", end)),
          transaction.get(restaurantRef.collection("paymentVoids").where("businessDate", "==", businessDate)),
        ]);
        const payments = [...currentPayments.docs, ...historicalPayments.docs.filter((entry) => !entry.data().businessDate)];

        const expenses =
          await transaction.get(
            restaurantRef
              .collection("expenses")
              .where(
                "businessDate",
                "==",
                businessDate
              )
          );

        let cashSales = 0;
        let cashExpenses = 0;

        const voidedIds = new Set(voids.docs.map((document) => document.id));
        payments.forEach((document) => {
          if (voidedIds.has(document.id)) return;
          const value = document.data();

          if (
            value.status === "completed" &&
            value.paymentMethod === "cash"
          ) {
            cashSales += paymentCents(
              value.total
            );
          }
        });

        expenses.forEach((document) => {
          const value = document.data();

          if (
            value.status === "recorded" &&
            value.paymentMethod === "cash"
          ) {
            cashExpenses += paymentCents(
              value.amount
            );
          }
        });

        const expected =
          opening +
          cashSales -
          cashExpenses -
          otherOut;

        const closing = {
          businessDate,

          openingCash: opening / 100,

          cashSales: cashSales / 100,

          cashExpenses: cashExpenses / 100,

          otherCashOut: otherOut / 100,

          expectedCash: expected / 100,

          countedCash: counted / 100,

          difference:
            (counted - expected) / 100,

          notes: notes.trim(),

          closedBy: admin.uid,

          staffName: admin.name || admin.username,
        };

        transaction.create(closingRef, {
          ...closing,

          createdAt:
            FieldValue.serverTimestamp(),
        });

        return {
          success: true,
          alreadyClosed: false,
          ...closing,
        };
      }
    );
  }
);

/* ==========================================
   DYNAMIC TABLE MANAGEMENT
========================================== */

function getTableId(number) {
  return `table_${String(number).padStart(2, "0")}`;
}

async function requireDiningSetup(transaction, restaurantRef) {
  const settings = await transaction.get(restaurantRef.collection("settings").doc("general"));
  if (settings.data()?.initialized !== true) {
    throw new HttpsError("failed-precondition", "Initialize the restaurant from the dashboard first.");
  }
}

function validateTableId(tableId) {
  if (
    typeof tableId !== "string" ||
    !/^table_(0[1-9]|[1-9][0-9]|100)$/.test(tableId)
  ) {
    throw new HttpsError(
      "invalid-argument",
      "Invalid table ID."
    );
  }
}

function createTableData(
  restaurantId,
  number,
  name,
  capacity,
  area
) {
  return {
    id: getTableId(number),

    tableNumber: number,

    name:
      name ||
      `Table ${String(number).padStart(2, "0")}`,

    restaurantId,

    capacity,

    area,

    active: true,

    status: "available",

    activeOrderId: null,

    createdAt:
      FieldValue.serverTimestamp(),

    updatedAt:
      FieldValue.serverTimestamp(),
  };
}

/* ==========================================
   ADD NEW TABLE
========================================== */

exports.addRestaurantTable = onCall(
  options,
  async (request) => {
    const {
      name = "",
      capacity = 4,
      area = "Ground Floor",
      requestId,
    } = request.data || {};

    validateOrderId(requestId);
    if (
      typeof name !== "string" ||
      name.length > 60 ||
      typeof area !== "string" ||
      area.length > 80 ||
      !Number.isInteger(capacity) ||
      capacity < 1 ||
      capacity > 100
    ) {
      throw new HttpsError(
        "invalid-argument",
        "Invalid table details."
      );
    }

    return db.runTransaction(
      async (transaction) => {
        const admin =
          await getOrderOperator(
            transaction,
            request,
            ["admin"]
          );

        const restaurantRef = db
          .collection("restaurants")
          .doc(admin.restaurantId);

        const tablesRef =
          restaurantRef.collection("tables");

        await requireDiningSetup(transaction, restaurantRef);
        const snapshot =
          await transaction.get(tablesRef);

        const tables = snapshot.docs.map(
          (document) => document.data()
        );

        const creationKey = createHash("sha256").update(JSON.stringify([admin.uid, requestId])).digest("hex");
        const creationHash = createHash("sha256")
          .update(JSON.stringify([name.trim(), capacity, area.trim() || "Ground Floor"])).digest("hex");
        const previous = snapshot.docs.find((entry) => entry.data().creationKey === creationKey);
        if (previous) {
          const table = previous.data();
          if (table.creationHash !== creationHash) {
            throw new HttpsError("already-exists", "This request already created a table with different details.");
          }
          return { success: true, tableId: previous.id, tableNumber: table.tableNumber };
        }

        const lastNumber = Math.max(
          0,
          ...tables.map(
            (table) => Number(table.tableNumber) || 0
          )
        );

        const nextNumber = lastNumber + 1;

        if (nextNumber > 100) {
          throw new HttpsError(
            "failed-precondition",
            "Maximum table limit reached."
          );
        }

        const tableRef = tablesRef.doc(
          getTableId(nextNumber)
        );

        const table = createTableData(
          admin.restaurantId,
          nextNumber,
          name.trim(),
          capacity,
          area.trim() || "Ground Floor"
        );

        transaction.create(
          tableRef,
          { ...table, creationKey, creationHash }
        );

        transaction.update(restaurantRef, {
          totalTables: tables.length + 1,

          activeTableCount:
            tables.filter(
              (item) => item.active === true
            ).length + 1,

          updatedAt:
            FieldValue.serverTimestamp(),
        });

        return {
          success: true,
          tableId: tableRef.id,
          tableNumber: nextNumber,
        };
      }
    );
  }
);

/* ==========================================
   EDIT TABLE DETAILS
========================================== */

exports.updateRestaurantTable = onCall(
  options,
  async (request) => {
    const {
      tableId,
      name,
      capacity,
      area,
    } = request.data || {};

    validateTableId(tableId);

    if (
      typeof name !== "string" ||
      !name.trim() ||
      name.length > 60 ||
      typeof area !== "string" ||
      area.length > 80 ||
      !Number.isInteger(capacity) ||
      capacity < 1 ||
      capacity > 100
    ) {
      throw new HttpsError(
        "invalid-argument",
        "Invalid table information."
      );
    }

    return db.runTransaction(
      async (transaction) => {
        const admin =
          await getOrderOperator(
            transaction,
            request,
            ["admin"]
          );

        const ref = db
          .collection("restaurants")
          .doc(admin.restaurantId)
          .collection("tables")
          .doc(tableId);

        const snapshot =
          await transaction.get(ref);

        if (!snapshot.exists) {
          throw new HttpsError(
            "not-found",
            "Table not found."
          );
        }

        transaction.update(ref, {
          name: name.trim(),
          capacity,
          area: area.trim(),

          updatedAt:
            FieldValue.serverTimestamp(),
        });

        return {
          success: true,
        };
      }
    );
  }
);

/* ==========================================
   ENABLE / DISABLE TABLE
========================================== */

exports.setRestaurantTableActive = onCall(
  options,
  async (request) => {
    const {
      tableId,
      active,
    } = request.data || {};

    validateTableId(tableId);

    if (typeof active !== "boolean") {
      throw new HttpsError(
        "invalid-argument",
        "Invalid table status."
      );
    }

    return db.runTransaction(
      async (transaction) => {
        const admin =
          await getOrderOperator(
            transaction,
            request,
            ["admin"]
          );

        const restaurantRef = db
          .collection("restaurants")
          .doc(admin.restaurantId);

        const tablesRef =
          restaurantRef.collection("tables");

        const snapshot =
          await transaction.get(tablesRef);

        const target = snapshot.docs.find(
          (document) => document.id === tableId
        );

        if (!target) {
          throw new HttpsError(
            "not-found",
            "Table not found."
          );
        }

        const table = target.data();

        if (
          !active &&
          (
            table.status !== "available" ||
            table.activeOrderId
          )
        ) {
          throw new HttpsError(
            "failed-precondition",
            "Cannot disable a table with an active order or reservation."
          );
        }

        const activeCount =
          snapshot.docs.filter(
            (document) =>
              document.id === tableId
                ? active
                : document.data().active === true
          ).length;

        transaction.update(target.ref, {
          active,

          updatedAt:
            FieldValue.serverTimestamp(),
        });

        transaction.update(restaurantRef, {
          activeTableCount: activeCount,

          updatedAt:
            FieldValue.serverTimestamp(),
        });

        return {
          success: true,
          active,
          activeTableCount: activeCount,
        };
      }
    );
  }
);

/* ==========================================
   QUICK TABLE CONFIGURATION
========================================== */

exports.configureRestaurantTables = onCall(options, async (request) => {
  const rawCount = request.data?.count;
  const count = typeof rawCount === "string" ? Number(rawCount) : rawCount;
  if (!Number.isInteger(count) || count < 1 || count > 100) {
    throw new HttpsError("invalid-argument", "Select between 1 and 100 tables.");
  }

  try {
    return await db.runTransaction(async (transaction) => {
      const admin = await getOrderOperator(transaction, request, ["admin"]);
      const restaurantRef = db.collection("restaurants").doc(admin.restaurantId);
      const tablesRef = restaurantRef.collection("tables");
      if (!(await transaction.get(restaurantRef)).exists) {
        throw new HttpsError("not-found", "Restaurant document not found.");
      }
      await requireDiningSetup(transaction, restaurantRef);
      const snapshot = await transaction.get(tablesRef);
      const existing = new Map();

      for (const document of snapshot.docs) {
        const table = document.data();
        const saved = table.tableNumber;
        const number = saved == null || saved === ""
          ? Number(document.id.slice("table_".length))
          : typeof saved === "string" ? Number(saved) : saved;
        if (!Number.isInteger(number) || number < 1 || number > 100) {
          throw new HttpsError("failed-precondition", `Invalid table number on ${document.id}.`);
        }
        if (existing.has(number)) {
          throw new HttpsError("failed-precondition", `Duplicate table number: ${number}.`);
        }
        existing.set(number, { document, table });
      }

      for (const [number, { document, table }] of existing) {
        if (document.id !== getTableId(number)) {
          throw new HttpsError("failed-precondition", `Table document ${document.id} must match table number ${number}.`);
        }
        if (number > count && (table.status !== "available" || table.activeOrderId)) {
          throw new HttpsError("failed-precondition", `${table.name || document.id} is occupied or reserved.`);
        }
      }

      for (const [number, { document, table }] of existing) {
        const active = number <= count;
        if (table.active !== active || table.tableNumber !== number) {
          transaction.update(document.ref, { active, tableNumber: number, updatedAt: FieldValue.serverTimestamp() });
        }
      }

      let createdTables = 0;
      for (let number = 1; number <= count; number++) {
        if (existing.has(number)) continue;
        transaction.create(tablesRef.doc(getTableId(number)),
          createTableData(admin.restaurantId, number, "", 4, "Ground Floor"));
        createdTables++;
      }

      transaction.update(restaurantRef, {
        totalTables: snapshot.size + createdTables,
        activeTableCount: count,
        updatedAt: FieldValue.serverTimestamp(),
      });
      return { success: true, activeTableCount: count, createdTables };
    });
  } catch (error) {
    if (error instanceof HttpsError) throw error;
    console.error("configureRestaurantTables failed", {
      count, code: error.code, message: error.message, stack: error.stack,
    });
    throw new HttpsError("internal", "Unable to configure tables. Check the Cloud Functions logs.");
  }
});

# NeeZ Restaurant POS

The [v1.0 release and handover guide](RELEASE.md) covers staging, production deployment, device setup, backups, and acceptance testing.

## Firebase setup

1. Copy `.env.example` to `.env` if needed. Fill in the Firebase web app configuration for your project.
2. In Firebase Console, enable **Email/Password** under **Authentication → Sign-in method** and create a Firestore database.
3. Under **Authentication → Users**, create the three development accounts below if they do not already exist. Use each temporary PIN from the setup brief as the Firebase password. For each account, create `users/<Auth UID>` in Firestore using its corresponding Auth UID.

   | Name | Username | Firebase sign-in identifier | Role |
   | --- | --- | --- | --- |
   | Super Admin | `superadmin` | `superadmin@neezpos.example` | `admin` |
   | Super Cashier | `supercashier` | `supercashier@neezpos.example` | `cashier` |
   | Super Kitchen | `superkitchen` | `superkitchen@neezpos.example` | `kitchen` |

   | Field | Type | Value |
   | --- | --- | --- |
   | `name` | string | Staff member's display name |
   | `username` | string | Username from the table above |
   | `role` | string | `admin`, `cashier`, or `kitchen` |
   | `restaurantId` | string | `restaurant_001` |
   | `active` | boolean | true |

   Keep PINs in Firebase Authentication only. Replace temporary PINs with private, unique PINs before deployment. Existing waiter profiles require reassignment to a supported role to sign in.

4. Publish [firestore.rules](firestore.rules) from **Firestore Database → Rules**, or run `firebase deploy --only firestore:rules --project YOUR_PROJECT_ID` from this directory with the Firebase CLI.
5. Sign in as Super Admin and click **Dashboard → Initialize restaurant database**. This creates the restaurant document, general settings, and 15 starter tables with four seats each. Use **Tables** to change the dining area after setup. Re-running setup preserves the existing configuration. [Firestore transactions](https://firebase.google.com/docs/firestore/manage-data/transactions)

See the Firebase guides for [email/password authentication](https://firebase.google.com/docs/auth/web/password-auth) and [Firestore Security Rules](https://firebase.google.com/docs/firestore/security/get-started).

## Staff management

In Firestore, add the boolean `isSuperAdmin: true` to the original owner's existing `users/<Auth UID>` document. Keep the same Auth UID and credentials. The other profiles can stay as they are. The callable backend authorizes the owner from that document and scopes staff operations to the owner's restaurant.

Deploy the Functions from an authenticated Firebase CLI session using a Firebase project on Blaze. This deploy command targets the `rajainawa` alias in `.firebaserc`. [Firebase Functions deployment requirements](https://firebase.google.com/docs/functions/manage-functions)

```sh
npm ci --prefix functions
firebase deploy --only functions --project rajainawa
```

Open **Staff** as an administrator. Super Admins can create and manage administrators, cashiers, and kitchen staff. Regular administrators can view their own profile and manage cashier and kitchen accounts in their restaurant. The protected Super Admin and the signed-in administrator's own account are read-only in this screen.

Usernames and roles are fixed after creation. Use at least eight numeric digits for administrator PINs and six for other staff. Staff management requires an internet connection. Deactivation revokes sign-in sessions when connected, and cached offline access can persist until reconnection. Staff changes write best-effort audit records, readable by Super Admins in the same restaurant.

```powershell
firebase deploy --only functions:createStaff,functions:getStaff,functions:updateStaff,functions:setStaffStatus,functions:resetStaffPin,firestore:rules --project STAGING_PROJECT_ID
```

## Run and verify

### Sales reports, expenses, and cash closing

```sh
firebase deploy --only functions:createExpense,functions:closeCashDay,functions:completePayment,firestore:rules --project rajainawa
```

Admins can select a Colombo date range under **Sales Reports**, export a complete live report to CSV, or print it. The earnings estimate subtracts recorded kitchen-ticket ingredient consumption and operating expenses from completed payments. Record stock purchases through Inventory to avoid counting them again as operating expenses. New payments update the daily summary automatically. Historical receipts remain included in reports.

Use **Cash Closing** after reconciling bills and offline orders on all cashier devices. Expected cash is opening cash plus completed cash payments minus recorded cash expenses and other cash outflows. Closing a day locks further payments and expenses for that business date. Reopening and reversals are outside this phase.

### Live admin dashboard

Open **Dashboard** as admin. Revenue, discounts and completed bill counts use successful payments in the Asia/Colombo business day. Unpaid orders appear under outstanding bills. The chart can switch between the last 7 and 30 days, and cached readings are labeled. No new Functions or Firestore rules are required after the earlier phases are deployed.

### Inventory and recipes

```sh
firebase deploy --only functions:saveIngredient,functions:adjustInventoryStock,functions:saveProductRecipe,functions:createOrder,functions:addOrderItems,firestore:rules --project rajainawa
```

As admin, add ingredients in **Inventory** and record an opening adjustment or purchase. Enter quantities in grams, millilitres, or pieces. Purchase cost is the total for that purchase and updates weighted-average unit cost. Configure each portion under **Recipes**. **Stock movements** lists purchases, adjustments, waste, and kitchen-ticket consumption.

The server deducts stock when it accepts an order or an additional ticket, including orders synchronized after an outage. A ticket that exceeds available stock is rejected as a whole. Portions without a recipe can still be sold. If a stock adjustment is interrupted, reopen the ingredient on the same staff account and device to retry its saved request.

### Direct online ordering

The v2.0 test build sends initial dine-in and takeaway orders directly to Firestore. The order, kitchen ticket, and dine-in table occupancy are committed together. Orders need an internet connection and support up to four product/portion selections. A local draft keeps its original request ID when confirmation is interrupted.

For a direct order, kitchen staff can start preparation and mark the ticket ready. A cashier or administrator can mark it served. The ticket and order change status together. The legacy multiple-ticket workflow uses its existing callable.

Open a table or a takeaway card to add food or print an unpaid bill. Each addition creates a separate kitchen ticket. Takeaway customers can pay immediately, and their tickets remain active until collection. Dine-in checkout waits until all tickets are served and releases the table atomically. Use **Pay & print** or reprint a paid receipt from the takeaway board or **Payments**. Only administrators can apply discounts. Card and transfer entries record payments received externally.

Use a test restaurant with the updated Firestore rules. Older callable-created bills still use the legacy workflow. Inventory deduction, expenses, and cash closing require later migration work. Keep any previously queued orders intact and reconcile them before switching a cashier device.

### Legacy offline ordering

Deploy the updated order callables to enforce the saved draft's staff and restaurant scope:

```sh
firebase deploy --only functions:createOrder,functions:addOrderItems --project rajainawa
```

Build and preview the production PWA with `npm run build` and `npm run preview`. Use localhost or HTTPS for the service worker. Sign in online first, then open the POS so tables and menu data can be cached. Open any active bill or receipt you need to use offline.

Confirmed orders are stored in IndexedDB and synchronize when the same staff account has the app open and connected. The **Synchronization** page shows waiting, synced, and conflicting orders. Retry a conflict only after reviewing its server error. An unresolved order can be exported for review. The app never changes a queued price or reassigns an order to another table.

Payments require a live connection. Check the queue on the device that accepted the order before taking payment on a different device, since that other device cannot see the local queue. Kitchen devices receive the order after the server confirms it.

### Thermal receipts

```sh
firebase deploy --only functions:completePayment,firestore:rules --project rajainawa
```

As admin, open **Settings** to save the restaurant name, address, phone, optional logo, footer, and default paper width. Use **Print receipt** after a successful checkout or **Reprint** in **Payments**. The preview lets you switch between 58 mm and 80 mm for a single print. In the system print dialog, select the installed thermal printer and matching paper size, then disable browser headers and footers.

New receipts preserve the original purchased items, prices, payment, and restaurant branding. Older receipts display a reconstruction notice when they use the original order and current branding. The browser opens the print dialog. Physical printing depends on the connected printer and its driver. [Browser print layout](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Media_queries/Printing)

### Checkout and payments

Deploy the payment callable and payment rules:

```sh
firebase deploy --only functions:completePayment,firestore:rules --project rajainawa
```

As cashier or admin, open the active bill from the table or **Order History**. Mark every ticket as served before checkout. Cash payments show change. For card or bank transfer, verify payment externally and record its reference. Only administrators can apply discounts.

After confirmation, the payment appears under **Payments** and the table becomes available. If the result is uncertain, retry the same checkout or search **Payments** by order number before collecting again. Takeaway bills are available from **Order History**.

### Active bills and kitchen tickets

Deploy the updated callables, rules, and indexes together:

```sh
firebase deploy --only functions:createOrder,functions:addOrderItems,functions:updateKitchenOrderStatus,functions:migrateOrderTickets,firestore:rules,firestore:indexes --project rajainawa
```

If older bills already exist, sign in as Super Admin, open **Orders**, and choose **Migrate existing orders**. Run this before switching the kitchen to the new display. The migration preserves existing totals and preparation history.

As cashier, open an occupied table to see its unpaid bill. Send additional food to create a new kitchen ticket for only those items. Once the kitchen marks a ticket ready, choose **Mark as served** from the bill. The table stays occupied until payment support is added. Use **Order History** to review both active and previous orders.

### Kitchen display

Deploy the kitchen status callable and history index:

```sh
firebase deploy --only functions:updateKitchenOrderStatus,firestore:indexes --project rajainawa
```

After the index is enabled, sign in as a cashier and kitchen user in separate browser sessions. Send a dining or takeaway order from the cashier screen. In **Kitchen Orders**, enable sound, then move the incoming ticket through **Start preparing** and **Mark as ready**. Finished tickets appear in **Completed Orders**, which shows the 50 most recently prepared orders. Previously loaded tickets remain viewable during an outage, and status actions require a live connection.

### Cashier ordering

Publish the Firestore rules and deploy the order function from an authenticated Firebase CLI session:

```sh
firebase deploy --only firestore:rules,functions:createOrder --project rajainawa
```

Initialize the restaurant, then add an active category and an available product. As a cashier or admin, open **Point of Sale**, choose a table or **Takeaway**, and add portions to the draft. Drafts are stored on the current browser and can be edited offline. **Send to kitchen** requires a connection and reserves an available table when the order is saved. If a submission cannot be confirmed, retry the same draft to recover its status.

### Restaurant setup and menu

After setup, open **Tables** as an admin or **Point of Sale** as a cashier to check the dining area. Load the tables online before checking offline viewing on the same device and staff account.

Admins can add or edit tables, enable or disable them individually, or enable the first N numbered tables with a preset or a custom count from 1 to 100. Disabled tables retain their IDs and historical records. Sync pending cashier orders on every device before reducing the count. Firestore protects occupied and reserved tables, and rejects queued orders for tables that have since been disabled.

The first Firebase Free Edition migration moves table management to Firestore transactions. Publish the updated rules to the verified staging project before using the updated table page:

```powershell
firebase deploy --only firestore:rules --project STAGING_PROJECT_ID
```

Staff, cashier orders, kitchen updates, payments, inventory, and financial mutations still require their existing Cloud Functions. They are subsequent migration phases.

To add menu data, sign in as an admin and open **Categories**. Create an active category, then open **Products** and add an item with at least one enabled size and an LKR price. The app creates the subcollections on the first save. A category that is inactive or archived makes its products unavailable for ordering.

To check offline reads, load both menu pages online, then disconnect and revisit them in the same staff session. Menu editing requires a server-confirmed connection. Product photos are compressed to JPEG thumbnails and stored with the product.

```sh
npm install
npm run dev
```

- Sign in at `/login` with the account username and PIN. Admins land on `/admin`, cashiers on `/pos`, and kitchen staff on `/kitchen`.
- Confirm admins can switch between all three workspaces. Confirm cashiers are redirected from `/kitchen` to `/pos`, kitchen staff are redirected from `/pos` to `/kitchen`, and signed-out users are redirected to `/login`.
- Try an incorrect password. Set a test profile's `active` field to `false` while signed in and connected, then confirm it loses workspace access.
- Refresh while signed in. To check cached profile access, load the workspace online, then disconnect Firestore or take the device offline while the app is still open.
- For a phone on the same Wi-Fi, run `npm run dev -- --host 0.0.0.0` and open the network address Vite prints.

Persistent sessions are intended for trusted restaurant devices. Cached profiles reflect the last profile received, so a role change or deactivation can take effect once Firebase reconnects. The app shell requires connectivity to load in a fresh tab during this phase. [Firebase Auth persistence](https://firebase.google.com/docs/auth/web/auth-state-persistence) · [Firestore offline cache](https://firebase.google.com/docs/firestore/manage-data/enable-offline)

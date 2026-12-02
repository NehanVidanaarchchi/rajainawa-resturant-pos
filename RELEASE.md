# Rajainawa Restaurant POS v1.0 release and handover

Use an isolated Firebase project for acceptance testing and one designated cashier workstation for the initial pilot. The repository alias `rajainawa` points to `rajainawaresturants-44535`. Verify the intended production project, the build's `VITE_FIREBASE_PROJECT_ID`, and the Firebase CLI target before any deployment. A Hosting preview uses whichever backend is configured in the build.

## Staging and production

1. Sign in with the Firebase CLI and check `firebase projects:list`. Populate the target environment from `.env.example`. Keep staff PINs and Admin SDK credentials outside the application and repository.
2. Compare the target project's existing indexes with `firestore.indexes.json`. Deploy the backend to the isolated test project, build for that same project, and publish the test channel.

   ```powershell
   firebase deploy --only functions,firestore:rules,firestore:indexes --project STAGING_PROJECT_ID
   npm.cmd run build
   firebase hosting:channel:deploy testing --expires 7d --project STAGING_PROJECT_ID
   ```

3. Register the web app with App Check using reCAPTCHA Enterprise, authorize the intended hosting domains, and set `VITE_RECAPTCHA_ENTERPRISE_SITE_KEY` for the build. Verify valid tokens and cashier, kitchen, and admin requests in staging. After verification, set `enforceAppCheck: true` in the shared callable options in `functions/index.js`, redeploy to staging, and repeat the workflow checks.
4. Rotate the original protected Super Admin PIN using the authorized Firebase administrator workflow. Use **Staff** to assign unique credentials to named staff and deactivate test accounts. Share credentials privately.
5. Complete the acceptance checks below and resolve the open pilot limitations before deploying to production. Rebuild with the verified production environment and verify the reported HTTPS URL.

   ```powershell
   firebase deploy --only functions,firestore:rules,firestore:indexes --project PRODUCTION_PROJECT_ID
   npm.cmd run build
   firebase deploy --only hosting --project PRODUCTION_PROJECT_ID
   ```

## Acceptance checks

| Area | Checks |
| --- | --- |
| Authentication and security | Sign in as Super Admin, cashier, and kitchen staff. Reject an incorrect PIN and synchronization by a deactivated account. Reject direct unauthorized writes and cross-restaurant reads. Verify every development credential has been replaced. |
| Restaurant operations | Create a category, multi-portion product, and staff account. Verify the 15 starter tables and test the change to 5, 10, and 20 enabled tables. Send dine-in and takeaway orders, including an order above table 15, and verify separate kitchen tickets transition through preparing, ready, and served. |
| Billing and receipts | Take cash with change, card, and transfer. Apply an administrator discount. Verify duplicate payment protection, interrupted payment recovery, and automatic table release. Print 58 mm and 80 mm receipts and reprint from payment history. |
| Offline reliability | Launch offline with the cached menu, queue dine-in and takeaway orders, restart the browser, and verify draft recovery and synchronization. Replay the same request and verify one order. Test price and stock conflicts, and confirm checkout waits for unresolved local orders. |
| Inventory and reporting | Purchase ingredients, save portion recipes, check stock deduction and duplicate protection, and verify low-stock warnings. Check live dashboard updates, sales totals, expenses, CSV exports, and cash reconciliation. |
| Deployment and handover | Verify the production build and Firebase rules. Exercise enforced App Check and HTTPS Hosting. Check the mobile admin layout, install the PWA on each device, perform a backup restore drill, and record client acceptance. |

Local release checks cover the production build, lint, preview routes and PWA assets over HTTP, and emulator permissions for roles, inactive staff, and tenant boundaries. The emulator also verified dine-in and takeaway orders, kitchen transitions, order replay, cash/card/transfer checkout, payment replay, and table release. Sign-in, browser/offline workflows, hardware printing, App Check, and the hosted environment require acceptance testing.

Stock reversals for cancelled orders, audited corrections after cash closing, and reconciliation across cashier workstations remain open. Any controlled pilot must exclude those workflows and use one designated cashier device. Confirm the cashier's synchronization center is clear before closing the register, including when the administrator closes it from a different device.

## Owner handover

- Record the verified Hosting URL, named administrator and staff accounts, support contact, and agreed support terms. Deliver login credentials separately through a secure channel.
- Install the HTTPS PWA from Chrome or Edge on the cashier and kitchen devices. On Android use the browser install option. On iPhone use Safari's **Share → Add to Home Screen**. Verify each device opens the correct role's workspace.
- Train staff with complete staging transactions. Show the manager how to edit categories, portions, prices, and receipt settings. Set receipt width to 58 mm or 80 mm, select the matching paper size in the printer driver, and verify a sample receipt.
- Use **Synchronization Center** to review and resolve queued orders before maintenance. Keep the browser profile and site data intact until queued orders are synchronized. Apply a POS update only after completing active transactions and clearing the queue.
- Reconcile cash using opening cash, cash sales, cash expenses, other cash out, and the physical count. Review any difference before submitting a daily cash closing.
- Configure Firestore backups in the verified Google Cloud project. Use seven-day daily and four-week weekly retention as starting values. Restore into an isolated database for the drill. Archive monthly financial CSV exports, retain a private source backup, plan Firebase Authentication account recovery separately, and configure billing alerts. Back up unresolved workstation orders separately from Firestore.

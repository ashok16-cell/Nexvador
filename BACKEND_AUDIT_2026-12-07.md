# NEXVADORAQ HireHub — Backend audit (7 December 2026)

## Scope checked
Repository source reviewed: `functions/index.js`, `functions/package.json`, `firestore.rules`, `storage.rules`, `firebase.json`, and the production web client references in `worker-app/index.html`.

This is a source audit only. It does not prove live Firebase deployment, device-level behavior, or production data correctness.

## Cloud Functions found in `functions/index.js`
- `sendHireHubPush` — sends FCM notifications from notification documents.
- `notifyCustomerOnWorkerCompletion` — creates customer/requester notification when a worker submits completion.
- `confirmCustomerWorkCompletion` — callable; checks signed-in customer/company ownership, marks booking completed and releases worker booking locks.
- `getOrCreateHireHubDisplayId` — callable; assigns unique public numeric IDs for worker/company/customer profiles.
- `startWorkWithCustomerId` — callable; verifies customer numeric ID and accepted booking before starting work.
- `acceptWorkerBooking` — callable; transactionally accepts a booking and creates the worker active-booking lock.

The client source calls the four callable functions above for booking acceptance, customer completion, work start and numeric ID assignment. Push delivery is event-triggered.

## Findings requiring follow-up
1. No account-deletion callable or authenticated deletion-request backend was found. The public deletion page currently prepares an email; it does not delete data.
2. Deletion must be designed around the actual data model. Do not blindly delete shared jobs, applications, bookings, payroll/payment evidence, messages, reviews, or dispute records. Decide per collection whether to delete, anonymize, detach, or retain under a documented legal basis.
3. The account profile rule currently allows a user to delete their own profile only through no direct rule; `users/{uid}` deletion is admin-only. Worker public profiles can be deleted by their owner. This means self-service deletion is not implemented by rules alone.
4. The Storage rules allow owners to delete files under `workerAssets/{uid}/...` and `profilePhotos/{uid}/...`, but no server-side account-wide cleanup workflow was found.
5. FCM trigger code exists, but actual delivery depends on valid device tokens and runtime configuration. Source presence is not proof of delivery on a physical Android device.
6. Firestore rules and callable-function ownership checks require emulator/integration testing against representative worker, customer, company and admin accounts before release.

## Release gate
- Do not claim backend complete until account deletion/retention behavior is implemented and tested, the callable functions and security rules pass integration tests, and a release build is smoke-tested.
- Do not perform destructive deletion on shared operational records without an approved retention/redaction policy.
- Signed Play Store AAB remains a separate release task and requires owner-managed signing secrets.

## Confirmed source-level status
- Six Cloud Function exports are present.
- Four callable endpoints are referenced by the web app source.
- Firebase configuration points to the `functions` directory and includes Firestore and Storage rules.
- Account deletion is not implemented as a backend workflow.

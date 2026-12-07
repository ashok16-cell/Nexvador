# NEXVADORAQ HireHub — Release Readiness Tracker
Last reviewed: 7 December 2026
Target launch: 25 December 2026

## Confirmed completed
- [x] App testing — confirmed by project owner.
- [x] Public account-deletion request webpage published. This currently prepares an email request; it does not automatically delete accounts.
- [x] Play Store listing draft added.
- [x] Data Safety verification worksheet added.
- [x] Web app manifest branding updated to NEXVADORAQ HireHub with purple/white theme.

## Pending — engineering
- [ ] Implement and test secure account deletion across Firebase Authentication, Firestore documents/subcollections and Firebase Storage. Do not delete records needed for legal, dispute or fraud-prevention retention.
- [ ] Audit privacy policy against the exact release build, SDKs and actual data flows.
- [ ] Verify final Android app icon is a 512x512 PNG and feature graphic is 1024x500.
- [ ] Capture current, genuine app screenshots from the final release build.
- [ ] Configure and generate a signed release AAB. Requires owner-managed GitHub Actions secrets: ANDROID_KEYSTORE_BASE64, ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS, ANDROID_KEY_PASSWORD. If Firebase config is required in the Android build, also configure GOOGLE_SERVICES_JSON_BASE64.
- [ ] Inspect AAB package ID, version code/name, target SDK, permissions, signing certificate and runtime behavior.
- [ ] Complete end-to-end release smoke test on the signed build.

## Pending — Play Console / owner action
- [ ] Confirm Play Developer account, payment and identity verification.
- [ ] Create/configure Play Console app entry.
- [ ] Complete Data Safety form based on verified production behavior.
- [ ] Provide reviewer access instructions and test credentials if login is required.
- [ ] Complete ads declaration, target audience and content rating.
- [ ] Check account-specific testing and production access requirements.
- [ ] Upload AAB, submit for review and obtain approval.

## Pending — launch
- [ ] Finalize public launch artwork with correct website URL: https://nexvadoraq.web.app/
- [ ] Prepare launch posts and publish campaign for 25 December 2026.

## Latest deployment note
The 7 December 2026 commits triggered GitHub Actions workflows. Check the latest Actions run results before treating the newest changes as deployed. A successful build/deployment does not itself prove Play Store readiness or end-to-end app behavior.

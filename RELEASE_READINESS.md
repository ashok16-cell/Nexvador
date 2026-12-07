# NEXVADORAQ HireHub — Release Readiness Tracker
Last reviewed: 7 December 2026 (13:22 UTC)
Target launch: 25 December 2026

## Confirmed completed
- [x] App testing — confirmed by project owner.
- [x] Public account-deletion request webpage published. This currently prepares an email request; it does not automatically delete accounts.
- [x] Play Store listing draft added.
- [x] Data Safety verification worksheet added.
- [x] Web app manifest branding updated to NEXVADORAQ HireHub with purple/white theme.

## Pending — engineering
- [x] Implement authenticated account-deletion request intake and Super Admin review workflow (request status only; verified in `functions/index.js`).
- [ ] Implement and test actual approved account deletion across Firebase Authentication, Firestore documents/subcollections and Firebase Storage, with legal/dispute/fraud retention safeguards. Current review callable does not delete accounts.
- [ ] Audit privacy policy against the exact release build, SDKs and actual data flows.
- [ ] Verify generated Android app icon (512x512 PNG) and feature graphic (1024x500) visually and approve final branding. Workflows contain generators; final artwork still needs owner review.
- [ ] Capture current, genuine app screenshots from the final release build.
- [ ] Configure GOOGLE_SERVICES_JSON_BASE64 (the four Android signing secrets have been added by the owner) and generate a signed release AAB.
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

## Latest deployment and build note
- 7 December 2026: Latest website Pages deployment succeeded (run 47829286072; commit 839a7b375389819b8ff68af736b03e803ed0306c).
- 7 December 2026: Android QA workflow succeeded; installable debug APK and unsigned AAB were uploaded as artifact `NEXVADORAQ-Android-QA-APK-and-unsigned-AAB` (run 47827803341).
- Owner screenshot confirmed the four signing secret names: ANDROID_KEYSTORE_BASE64, ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS, ANDROID_KEY_PASSWORD. Secret values cannot be inspected. GOOGLE_SERVICES_JSON_BASE64 is not yet confirmed; signed build remains blocked until it is added and validated.
- QA build is not a signed Play Store release. Check the signed AAB workflow and final smoke test before treating the app as release-ready.

- 7 December 2026: Latest Android QA run 47827829090 completed successfully; JavaScript validation, Capacitor Android setup, debug APK/unsigned AAB build and artifact upload all passed.

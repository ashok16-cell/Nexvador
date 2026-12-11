# NEXVADORAQ HireHub — Release Readiness Tracker
Last reviewed: 11 December 2026 (06:34 UTC)
Target launch: 25 December 2026 (target only; not guaranteed)

## Confirmed completed
- [x] Google Play Developer registration and $25 registration fee.
- [x] Google Play identity verification — Play Console displayed “Your identity has been verified successfully” on 11 December 2026.
- [x] India tax information — Accepted; submitted 10 December 2026.
- [x] Play Console app entry created: NEXVADORAQ HireHub.
- [x] Package name availability confirmed in Play Console: `com.nexvadoraq.app`.
- [x] App type selected as App; pricing selected as Free; Play App Signing and required declarations accepted during app creation (per owner screenshots).
- [x] Signed Release AAB workflow #16 completed successfully on 8 December 2026. Artifact: `NEXVADORAQ-HireHub-PlayStore-AAB`. Run: https://github.com/ashok16-cell/Nexvador/actions/runs/47989249893
- [x] Store listing draft added.
- [x] Data Safety verification worksheet added.
- [x] Public privacy policy and account-deletion request pages are published.
- [x] Website deployment succeeded (latest recorded Pages deployment run 1062, 8 December 2026).

## Pending — Play Console owner actions
- [ ] Verify phone number(s). Dashboard showed “Verify your phone numbers — Action required” before app creation; completion is not yet confirmed.
- [ ] Complete Store Listing: app description, app icon, feature graphic, genuine phone screenshots, category, contact details and website.
- [ ] Complete App Content declarations: Data Safety, App access/reviewer instructions, Ads, Content rating and Target audience.
- [ ] Upload the existing signed Release AAB to Internal Testing and review Play Console validation results.
- [ ] Start Closed Testing. This account's dashboard currently shows at least 12 testers opted in and a closed test running for at least 14 days before applying for production access. Current dashboard screenshot showed 0 testers opted in.
- [ ] Apply for Production access after the account-specific testing requirements are met.
- [ ] Submit production release for Google review and obtain approval.

## Pending — engineering / policy release gates
- [ ] Implement and test actual approved account deletion across Firebase Authentication, Firestore documents/subcollections and Firebase Storage, with appropriate legal/dispute/fraud retention safeguards. Current request/review flow does not itself erase the account and associated data.
- [ ] Audit Privacy Policy against the exact signed release AAB, SDKs and actual data flows.
- [ ] Verify generated app icon (512x512 PNG) and feature graphic (1024x500 PNG) visually before upload.
- [ ] Capture genuine screenshots from the final release build; do not use mock UI.
- [ ] Inspect AAB metadata (package ID, version code/name, target SDK, permissions and signing certificate) and perform final signed-build smoke testing, including login, core worker/customer flows, location permission behavior and live push notification delivery.
- [ ] Complete Data Safety answers only after verifying the production build and SDK behavior.

## Existing release materials
- Store listing draft: `PLAY_STORE_LISTING_DRAFT.md`.
- Data Safety worksheet: `DATA_SAFETY_AUDIT_WORKSHEET.md` (internal worksheet only; not a completed declaration).
- Kannada release notes: `PLAY_STORE_RELEASE_KN.md`.
- Privacy Policy: https://nexvadoraq.web.app/privacy.html
- Account deletion request page: https://nexvadoraq.web.app/delete-account.html
- Support: alluashok16@gmail.com

## Important status notes
- The older 7 December note saying the signed AAB was blocked is superseded by successful signed AAB workflow #16 on 8 December.
- AAB has been built but has not yet been uploaded to Play Console.
- The Play Console app entry exists, but the app is not published.
- The account-specific Closed Testing requirement shown in the user's Play Console is 12 testers opted in and at least 14 days of testing. Follow the live Console requirement if it changes.
- Play Console account actions, identity/phone verification and declarations must be completed by the account owner. This tracker does not claim those external actions are completed unless evidenced above.

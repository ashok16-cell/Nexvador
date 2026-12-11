# NEXVADORAQ HireHub — ಸಂಪೂರ್ಣ App ಮಾಹಿತಿ

ಕೊನೆಯ ಪರಿಶೀಲನೆ: 11 ಡಿಸೆಂಬರ್ 2026

## 1. Project ಮತ್ತು Play Store ಗುರುತು
- App ಹೆಸರು: NEXVADORAQ HireHub
- Android application ID / package name: `com.nexvadoraq.app`
- Live website: https://nexvadoraq.web.app/
- Privacy Policy: https://nexvadoraq.web.app/privacy.html
- Account deletion information: https://nexvadoraq.web.app/delete-account.html
- Support email: alluashok16@gmail.com
- Firebase project configured in client source: `nexvadoraq`

## 2. Repository ರಚನೆ
- `worker-app/`: HireHub web client / PWA source. Play Store Android package workflow ಈ source ಅನ್ನು ಬಳಸುತ್ತದೆ.
- `worker-app/native-android/`: ಪ್ರತ್ಯೇಕ Kotlin/Jetpack Compose native migration scaffold. ಇದು preview scaffold ಮಾತ್ರ; ಪೂರ್ಣ production feature implementation ಎಂದು ಪರಿಗಣಿಸಬಾರದು.
- `worker-booking/`: Worker booking web module / Capacitor configuration.
- `hr-app/`: HR app directory.
- `functions/`: Firebase Cloud Functions.
- `appwrite-functions/`: Appwrite booking-accept function source.
- `firestore.rules`, `storage.rules`, `firebase.json`: Firebase security ಮತ್ತು deployment configuration.
- `.github/workflows/playstore-aab.yml`: signed Play Store AAB build workflow.
- `PLAY_STORE_LISTING_DRAFT.md`, `DATA_SAFETY_AUDIT_WORKSHEET.md`, `RELEASE_READINESS.md`: Play Store listing, internal audit ಮತ್ತು release tracking.

## 3. HireHub ಬಳಕೆದಾರರ ಉದ್ದೇಶಿತ ಕಾರ್ಯಗಳು
### Workers
- Profile ರಚನೆ ಮತ್ತು skill/work experience ಮಾಹಿತಿ.
- Availability ಮತ್ತು ಕೆಲಸದ ಪ್ರಕಾರದ ಮಾಹಿತಿ.
- Job opportunities ಹುಡುಕುವುದು ಮತ್ತು ಅರ್ಜಿ ಸಲ್ಲಿಸುವುದು.
- Booking ಮತ್ತು work-status updates ನೋಡುವುದು.

### Customers
- ಸೇವೆ ನೀಡುವ workers ಹುಡುಕುವುದು.
- Worker booking request ಕಳುಹಿಸುವುದು.
- Booking status ಪರಿಶೀಲಿಸುವುದು ಮತ್ತು ಕೆಲಸದ ವಿವರಗಳನ್ನು coordinate ಮಾಡುವುದು.

### Companies
- Company profile.
- Job opportunities ಪ್ರಕಟಿಸುವುದು.
- Applications ಪರಿಶೀಲನೆ ಮತ್ತು hiring coordination.

ಲಭ್ಯವಿರುವ ಕಾರ್ಯಗಳು account type, service area, permissions ಮತ್ತು internet connection ಮೇಲೆ ಅವಲಂಬಿತವಾಗಿರಬಹುದು.

## 4. Firebase / Backend source ನಲ್ಲಿ ಕಂಡಿರುವುದು
`functions/index.js` ನಲ್ಲಿ ಕಂಡಿರುವ Cloud Function exports:
- `sendHireHubPush`
- `notifyCustomerOnWorkerCompletion`
- `confirmCustomerWorkCompletion`
- `getOrCreateHireHubDisplayId`
- `startWorkWithCustomerId`
- `acceptWorkerBooking`

Source audit ಪ್ರಕಾರ ನಾಲ್ಕು callable functions ಅನ್ನು client ಬಳಸುತ್ತದೆ. FCM trigger source ಇದೆ; ಆದರೆ ನೈಜ device push delivery ಪ್ರತ್ಯೇಕವಾಗಿ ಪರೀಕ್ಷಿಸಬೇಕು.

## 5. Android Play Store build settings
Play Store workflow `.github/workflows/playstore-aab.yml`:
- Package: `com.nexvadoraq.app`
- Minimum SDK: API 24 (Google Play Automatic Protection compatibility ಗಾಗಿ)
- Android SDK 36 platform/build tools ಅನ್ನು workflow install ಮಾಡುತ್ತದೆ.
- Release version name: 1.6
- Version code: GitHub Actions run number ಮೂಲಕ ಹೆಚ್ಚುತ್ತದೆ.
- Output: `NEXVADORAQ-HireHub-PlayStore-AAB` artifact.
- AAB signature verification ಮತ್ತು SHA-256 checksum workflow ನಲ್ಲಿ ನಡೆಯುತ್ತದೆ.

Signed release build ಗೆ GitHub Actions secrets ಅಗತ್ಯ:
- `ANDROID_KEYSTORE_BASE64`
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD`
- `GOOGLE_SERVICES_JSON_BASE64`

Keystore/password/JSON secrets ಅನ್ನು source code, commit, issue ಅಥವಾ chat ನಲ್ಲಿ ಹಾಕಬಾರದು.

## 6. Release workflow update
- Play Store AAB workflow ಈಗ `worker-app/**`, `functions/**`, Firestore/Storage rules ಮತ್ತು workflow file ಬದಲಾದಾಗ build trigger ಆಗುವಂತೆ ಹೊಂದಿಸಲಾಗಿದೆ.
- Build script SDK 24 ಮತ್ತು package ID ಪರಿಶೀಲಿಸುತ್ತದೆ.
- ಯಶಸ್ವಿ GitHub Actions run ನಂತರ ಮಾತ್ರ ಹೊಸ AAB artifact ಲಭ್ಯವಾಗುತ್ತದೆ.
- GitHub build ಯಶಸ್ಸು Play Console upload ಅಥವಾ Google review approval ಎಂದರ್ಥವಲ್ಲ.

## 7. ಪ್ರಸ್ತುತ ತಿಳಿದಿರುವ ಅಪೂರ್ಣತೆಗಳು / ಬಿಡುಗಡೆಗೆ ಮುನ್ನ ಪರಿಶೀಲನೆ
- Account deletion page ಪ್ರಸ್ತುತ email request flow ಮಾತ್ರ; Firebase Auth, Firestore ಮತ್ತು Storage data ಅನ್ನು ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಅಳಿಸುವ backend workflow ಇನ್ನೂ ಇಲ್ಲವೆಂದು backend audit ಗುರುತಿಸಿದೆ.
- FCM source ಇರುವುದರಿಂದಲೇ ನೈಜ push notification delivery ಸಾಬೀತಾಗುವುದಿಲ್ಲ.
- Firestore rules ಮತ್ತು callable functions ಗೆ emulator/integration testing ಅಗತ್ಯ.
- OTP/SMS, payments, Aadhaar identity verification, background GPS ಮತ್ತು production native booking functions ಈ repository source ನಿಂದ ಮಾತ್ರ ಸಕ್ರಿಯವಾಗಿವೆ ಎಂದು ಊಹಿಸಬಾರದು.
- Store listing, screenshots, app access, Data Safety, content rating, target audience ಮತ್ತು account deletion declarations ಅನ್ನು ನಿಜವಾದ release build ಗೆ ಹೊಂದಿಸಿ Play Console ನಲ್ಲಿ ಪೂರ್ಣಗೊಳಿಸಬೇಕು.
- Play Console ನಲ್ಲಿ internal/closed testing, testers ಮತ್ತು review ಹಂತಗಳು ಇನ್ನೂ ಪ್ರತ್ಯೇಕ owner actions.

## 8. ಮುಖ್ಯ release ಸೂಚನೆ
ಈ repositoryಯ `worker-app/native-android/` ಒಂದು native preview scaffold. Play Storeಗೆ ಬಳಸಬೇಕಾದ signed AAB workflow `.github/workflows/playstore-aab.yml` ಆಗಿದ್ದು, ಅದು ಪೂರ್ಣ `worker-app/` HireHub source ಅನ್ನು Android Capacitor projectಗೆ package ಮಾಡುತ್ತದೆ. Preview scaffoldನ ಚಿಕ್ಕ APK/AAB ಅನ್ನು Play Storeಗೆ upload ಮಾಡಬಾರದು.

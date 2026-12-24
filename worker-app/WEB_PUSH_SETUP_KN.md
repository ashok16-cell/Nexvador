# Browser Web Push setup

HireHub now includes Firebase Messaging browser-token registration and a background messaging service worker.

## One-time Firebase Console setup required
1. Open Firebase Console → project `nexvadoraq` → Project settings → Cloud Messaging.
2. Under Web Push certificates, generate a key pair or copy the existing public VAPID key.
3. Edit `worker-app/firebase-config.js` and set:
   `window.NEXVADORAQ_WEB_VAPID_KEY = "YOUR_PUBLIC_VAPID_KEY";`
4. Deploy Firebase Hosting. Users sign in on Chrome, open Notifications, tap **Enable Push Notifications**, and allow notifications.
5. Test by creating a Firestore `notifications/{id}` document for that signed-in user while Chrome is closed.

Only the public Web Push certificate key belongs in client configuration. Never put a service-account key or private VAPID key in the website. Browser push requires HTTPS and a supported browser. Device/browser notification settings and Android force-stop can still block delivery.

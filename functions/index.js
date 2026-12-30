const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { onDocumentCreated, onDocumentUpdated } = require("firebase-functions/v2/firestore");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const { getMessaging } = require("firebase-admin/messaging");
const { getAuth } = require("firebase-admin/auth");
const { getStorage } = require("firebase-admin/storage");
const { defineSecret } = require("firebase-functions/params");
const GEMINI_API_KEY = defineSecret("GEMINI_API_KEY");

initializeApp();

function englishPushText(notification, field) {
  const value = String(notification?.[field] || "");
  if (!/[\\u0C80-\\u0CFF]/.test(value)) return value;
  const type = String(notification?.eventType || "");
  if (field === "title") {
    if (type === "job_posted") return "New job opportunity available";
    if (type === "nearby_booking") return "New nearby work booking";
    return "NEXVADOR HIREHUB update";
  }
  if (type === "job_posted") return "A new job is available near you. Open HireHub to view the details and apply.";
  if (type === "nearby_booking") return "A new work booking is available nearby. Open HireHub to review and accept.";
  return "You have a new update. Open HireHub to view the details.";
}

exports.sendHireHubPush = onDocumentCreated(
  { document: "notifications/{notificationId}", region: "asia-south1" },
  async (event) => {
    const notification = event.data?.data();
    if (!notification?.recipientId) return;
    const db = getFirestore();
    let recipients = [];
    if (notification.audience === "superadmins" && notification.eventType === "user_registered") {
      const admins = await db.collection("users")
        .where("role", "==", "admin")
        .where("adminLevel", "==", "super")
        .where("active", "==", true)
        .get();
      recipients = admins.docs.map(doc => ({ ref: doc.ref, user: doc.data() }));
    } else {
      const userRef = db.collection("users").doc(String(notification.recipientId));
      const userSnap = await userRef.get();
      if (userSnap.exists) recipients = [{ ref: userRef, user: userSnap.data() || {} }];
    }
    const tokenOwners = [];
    for (const recipient of recipients) {
      const user = recipient.user || {};
      const tokens = [...new Set([
        ...(Array.isArray(user.fcmTokens) ? user.fcmTokens : []),
        ...(typeof user.fcmToken === "string" ? [user.fcmToken] : [])
      ].filter(token => typeof token === "string" && token.length > 20))];
      tokens.forEach(token => tokenOwners.push({ token, ref: recipient.ref, user }));
    }
    const unique = [...new Map(tokenOwners.map(x => [x.token, x])).values()].slice(0, 500);
    if (!unique.length) return;
    const result = await getMessaging().sendEachForMulticast({
      tokens: unique.map(x => x.token),
      notification: {
        title: englishPushText(notification, "title").slice(0, 120),
        body: englishPushText(notification, "message").slice(0, 300)
      },
      data: {
        notificationId: String(event.params.notificationId),
        eventType: String(notification.eventType || "hirehub_update"),
        jobId: String(notification.jobId || ""),
        bookingId: String(notification.bookingId || "")
      },
      android: { priority: "high", notification: { channelId: "default", sound: "default" } }
    });
    const invalidByUser = new Map();
    result.responses.forEach((response, index) => {
      if (!response.success && [
        "messaging/registration-token-not-registered",
        "messaging/invalid-registration-token"
      ].includes(response.error?.code)) {
        const item = unique[index];
        const list = invalidByUser.get(item.ref.path) || { ref: item.ref, user: item.user, tokens: [] };
        list.tokens.push(item.token);
        invalidByUser.set(item.ref.path, list);
      }
    });
    for (const item of invalidByUser.values()) {
      const remaining = (Array.isArray(item.user.fcmTokens) ? item.user.fcmTokens : [])
        .filter(token => !item.tokens.includes(token));
      await item.ref.set({
        fcmTokens: remaining,
        ...(item.user.fcmToken && item.tokens.includes(item.user.fcmToken) ? { fcmToken: "" } : {})
      }, { merge: true });
    }
  }
);


// Notify only the booking customer/requester when a worker submits completion.
exports.notifyCustomerOnWorkerCompletion = onDocumentUpdated(
  { document: "workerBookings/{bookingId}", region: "asia-south1" },
  async (event) => {
    const before = event.data?.before?.data() || {};
    const after = event.data?.after?.data() || {};
    if (before.workerCompletionStatus === "submitted" ||
        after.workerCompletionStatus !== "submitted") return;

    const recipients = [...new Set(
      [after.requesterId, after.customerId, after.companyId]
        .filter(uid => typeof uid === "string" && uid && uid !== String(after.workerCompletedBy || ""))
    )];
    if (!recipients.length) {
      console.warn("No customer/requester recipient found for worker completion.", event.params.bookingId);
      return;
    }

    const workerName = String(after.workerName || after.acceptedWorkerName || "Worker");
    const workName = String(after.category || after.title || "Work");
    const location = String(after.location || after.city || "Location not provided");
    const message = `${workerName} marked ${workName} as completed at ${location}. Please check the work and confirm completion.`.slice(0, 500);
    const db = getFirestore();
    const batch = db.batch();
    recipients.forEach(uid => {
      const notificationId = `worker_completion_${event.params.bookingId}_${uid}`;
      batch.set(db.collection("notifications").doc(notificationId), {
        actorId: String(after.workerCompletedBy || "system"),
        recipientId: uid,
        title: "Worker marked work complete — Customer confirmation required",
        message,
        eventType: "worker_completion_submitted",
        bookingId: event.params.bookingId,
        createdAt: require("firebase-admin/firestore").FieldValue.serverTimestamp(),
        read: false
      }, { merge: true });
    });
    await batch.commit();
    console.log("Customer completion notifications delivered to", recipients.length, "recipient(s).");
  }
);



/**
 * Customer confirms work completion. Admin SDK performs the booking update,
 * worker-lock release and worker notification atomically, independent of client
 * Firestore write permissions.
 */
// Customer completion endpoint; deployed independently to preserve legacy cloud functions.
exports.confirmCustomerWorkCompletion = onCall(
  { region: "asia-south1", memory: "256MiB" },
  async (request) => {
    if (!request.auth?.uid) {
      throw new HttpsError("unauthenticated", "Customer login is required.");
    }
    const uid = String(request.auth.uid);
    const bookingId = String(request.data?.bookingId || "").trim();
    if (!bookingId || bookingId.length > 160) {
      throw new HttpsError("invalid-argument", "Booking ID is invalid.");
    }

    const db = getFirestore();
    const userRef = db.collection("users").doc(uid);
    const bookingRef = db.collection("workerBookings").doc(bookingId);
    try {
      return await db.runTransaction(async (tx) => {
        const [userSnap, bookingSnap] = await Promise.all([
          tx.get(userRef),
          tx.get(bookingRef)
        ]);
        if (!userSnap.exists) {
          throw new HttpsError("permission-denied", "Customer profile was not found.");
        }
        const user = userSnap.data() || {};
        const role = String(user.role || "").toLowerCase();
        if (!["customer", "company"].includes(role) || user.active === false) {
          throw new HttpsError("permission-denied", "An active Customer account is required.");
        }
        if (!bookingSnap.exists) {
          throw new HttpsError("not-found", "Booking was not found.");
        }
        const booking = bookingSnap.data() || {};
        // Older HireHub bookings may store the public numeric customer/company
        // ID, while newer bookings store the Firebase Auth UID. Resolve both
        // against the authenticated user's own profile; never trust a client ID.
        const accountIds = new Set([
          uid,
          user.uid,
          user.displayId,
          user.customerId,
          user.companyId
        ].filter(value => value !== undefined && value !== null && String(value).trim())
          .map(value => String(value).trim()));
        const owners = [
          booking.requesterId,
          booking.customerId,
          booking.companyId,
          booking.user,
          booking.ownerId
        ].filter(value => value !== undefined && value !== null && String(value).trim())
          .map(value => String(value).trim());
        if (!owners.some(ownerId => accountIds.has(ownerId))) {
          console.warn("Customer completion ownership mismatch", {
            bookingId,
            uid,
            accountIds: [...accountIds],
            bookingOwnerFields: {
              requesterId: booking.requesterId || null,
              customerId: booking.customerId || null,
              companyId: booking.companyId || null,
              user: booking.user || null,
              ownerId: booking.ownerId || null
            }
          });
          throw new HttpsError("permission-denied", "This booking does not belong to your account. Please contact support with the Booking ID.");
        }
        if (booking.status === "Completed" &&
            booking.customerCompletionStatus === "confirmed" &&
            booking.customerConfirmedBy === uid) {
          return { bookingId, status: "Completed", alreadyCompleted: true };
        }
        if (booking.workerCompletionStatus !== "submitted") {
          throw new HttpsError("failed-precondition", "The worker has not submitted work completion yet.");
        }
        if (!["Confirmed", "Partially Filled"].includes(String(booking.status || ""))) {
          throw new HttpsError("failed-precondition", "This booking is not awaiting customer completion confirmation.");
        }

        const workerIds = Array.isArray(booking.acceptedWorkerIds)
          ? [...new Set(booking.acceptedWorkerIds.map(String))]
          : (booking.workerId ? [String(booking.workerId)] : []);
        if (!workerIds.length) {
          throw new HttpsError("failed-precondition", "No accepted worker is linked to this booking.");
        }
        if (booking.workerCompletedBy &&
            !workerIds.includes(String(booking.workerCompletedBy))) {
          throw new HttpsError("failed-precondition", "The completion submission does not match an accepted worker.");
        }

        const lockRefs = workerIds.map(workerId =>
          db.collection("workerActiveBookings").doc(workerId)
        );
        // Complete all transaction reads before writing.
        for (const lockRef of lockRefs) await tx.get(lockRef);

        const now = require("firebase-admin/firestore").FieldValue.serverTimestamp();
        tx.update(bookingRef, {
          status: "Completed",
          customerCompletionStatus: "confirmed",
          customerConfirmedAt: now,
          customerConfirmedBy: uid,
          updatedAt: now
        });
        lockRefs.forEach(lockRef => tx.delete(lockRef));

        const workerName = String(user.name || "Customer");
        const workName = String(booking.category || booking.title || "Work");
        const message = `Customer confirmed completion of ${workName}. Thank you.`.slice(0, 500);
        workerIds.forEach(workerId => {
          const notificationRef = db.collection("notifications")
            .doc(`customer_completion_${bookingId}_${workerId}`);
          tx.set(notificationRef, {
            actorId: uid,
            recipientId: workerId,
            title: "Customer confirmed work completion",
            message,
            eventType: "customer_confirmed_completion",
            bookingId,
            createdAt: now,
            read: false
          }, { merge: true });
        });
        return { bookingId, status: "Completed", alreadyCompleted: false };
      });
    } catch (error) {
      console.error("confirmCustomerWorkCompletion failed", {
        uid, bookingId, code: error?.code || "unknown",
        message: error?.message || String(error)
      });
      if (error instanceof HttpsError) throw error;
      throw new HttpsError(
        "internal",
        "Could not confirm work completion on the server.",
        { cause: String(error?.message || error).slice(0, 250) }
      );
    }
  }
);


// Deployment marker: ensure getOrCreateHireHubDisplayId is deployed to asia-south1 with the current HireHub backend.
// Resolve a worker by their official numeric HireHub User ID. Never expose users collection to client reads.
exports.lookupHireHubWorkerByNumericId = onCall({ region: "asia-south1" }, async (request) => {
  if (!request.auth?.uid) throw new HttpsError("unauthenticated", "Company login is required.");
  const db = getFirestore(), companySnap = await db.collection("users").doc(String(request.auth.uid)).get();
  const company = companySnap.exists ? companySnap.data() || {} : {};
  if (company.role !== "company" || company.active === false) {
    throw new HttpsError("permission-denied", "Active Company account is required.");
  }
  const numericId = String(request.data?.workerId || "").trim();
  if (!/^1[0-9]{5,}$/.test(numericId)) throw new HttpsError("invalid-argument", "Enter the worker's numeric HireHub User ID.");
  const registrySnap = await db.collection("hireHubNumericIds").doc(numericId).get();
  if (!registrySnap.exists || String(registrySnap.data()?.role || "") !== "worker") {
    throw new HttpsError("not-found", "Worker numeric User ID was not found.");
  }
  const workerUid = String(registrySnap.data()?.uid || "");
  if (!workerUid) throw new HttpsError("not-found", "Worker account is not linked to this numeric ID.");
  const workerSnap = await db.collection("users").doc(workerUid).get();
  if (!workerSnap.exists || workerSnap.data()?.role !== "worker" || workerSnap.data()?.active === false) {
    throw new HttpsError("not-found", "Active worker account was not found for this numeric ID.");
  }
  const worker = workerSnap.data() || {};
  if (String(worker.workerId || worker.displayId || "") !== numericId) {
    throw new HttpsError("failed-precondition", "Worker numeric ID verification failed. Contact support.");
  }
  return { workerUid, workerId: numericId, workerName: String(worker.name || "Worker") };
});

// Securely resolve an active worker account by registered email for company link requests.
// Deployment trigger revision: 2026-12-19.
exports.lookupHireHubWorkerByEmail = onCall({ region: "asia-south1" }, async (request) => {
  if (!request.auth?.uid) throw new HttpsError("unauthenticated", "Company login is required.");
  const db = getFirestore();
  const companySnap = await db.collection("users").doc(String(request.auth.uid)).get();
  const company = companySnap.exists ? companySnap.data() || {} : {};
  if (company.role !== "company" || company.active === false) {
    throw new HttpsError("permission-denied", "Active Company account is required.");
  }
  const email = String(request.data?.email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new HttpsError("invalid-argument", "Enter a valid registered worker email address.");
  }
  const matches = await db.collection("users").where("email", "==", email).where("role", "==", "worker").limit(2).get();
  if (matches.empty) throw new HttpsError("not-found", "No worker account found with this registered email.");
  if (matches.size > 1) throw new HttpsError("failed-precondition", "More than one worker account uses this email. Contact support.");
  const workerDoc = matches.docs[0], worker = workerDoc.data() || {};
  if (worker.active === false) throw new HttpsError("failed-precondition", "Worker account is inactive.");
  const authUser = await getAuth().getUser(workerDoc.id);
  if (!authUser.email || authUser.email.toLowerCase() !== email || !authUser.emailVerified) {
    throw new HttpsError("failed-precondition", "Worker must verify this email address before a company link request.");
  }
  return { workerUid: workerDoc.id, email, workerName: String(worker.name || "Worker") };
});

// Assign a unique numeric public HireHub ID to newly registered Worker, Company and Customer accounts.
exports.getOrCreateHireHubDisplayId = onCall({ region: "asia-south1" }, async (request) => {
  if (!request.auth?.uid) throw new HttpsError("unauthenticated", "Login ಅಗತ್ಯ.");
  const db = getFirestore(), uid = request.auth.uid;
  const userRef = db.collection("users").doc(uid);
  return db.runTransaction(async (tx) => {
    const userSnap = await tx.get(userRef);
    if (!userSnap.exists) throw new HttpsError("not-found", "User profile ಸಿಗಲಿಲ್ಲ.");
    const user = userSnap.data() || {}, role = String(user.role || "").toLowerCase();
    const config = {
      worker: { prefix: "1", field: "workerId", counter: "worker_numeric_id" },
      company: { prefix: "2", field: "companyId", counter: "company_numeric_id" },
      customer: { prefix: "3", field: "customerId", counter: "customer_numeric_id" }
    }[role];
    if (!config) throw new HttpsError("failed-precondition", "ಈ accountಗೆ Numeric ID ನೀಡಲಾಗುವುದಿಲ್ಲ.");
    const current = String(user.displayId || user[config.field] || "");
    if (new RegExp("^" + config.prefix + "[0-9]{5,}$").test(current)) {
      if (user.displayId !== current || user[config.field] !== current) tx.update(userRef, { displayId: current, [config.field]: current });
      return { displayId: current, [config.field]: current };
    }
    if (request.data?.newAccount !== true) throw new HttpsError("failed-precondition", "ಹಳೆಯ Accountಗೆ ಹೊಸ Numeric ID ನೀಡುವುದಿಲ್ಲ.");
    const counterRef = db.collection("systemCounters").doc(config.counter);
    const counterSnap = await tx.get(counterRef);
    let next = Math.max(100000, Number(counterSnap.exists ? counterSnap.data().value || 0 : 100000));
    let numericId, registryRef, registrySnap;
    do {
      next++;
      if (!Number.isSafeInteger(next) || next > 999999) throw new HttpsError("resource-exhausted", "Numeric ID ಮಿತಿ ಮುಗಿದಿದೆ.");
      numericId = config.prefix + String(next);
      registryRef = db.collection("hireHubNumericIds").doc(numericId);
      registrySnap = await tx.get(registryRef);
    } while (registrySnap.exists);
    const now = require("firebase-admin/firestore").FieldValue.serverTimestamp();
    tx.set(counterRef, { value: next, updatedAt: now }, { merge: true });
    tx.create(registryRef, { uid, role, createdAt: now });
    tx.update(userRef, { displayId: numericId, [config.field]: numericId });
    return { displayId: numericId, [config.field]: numericId };
  });
});



/** Worker starts work by verifying the customer's registered HireHub ID. */
exports.startWorkWithCustomerId = onCall({ region: "asia-south1", memory: "256MiB" }, async (request) => {
  if (!request.auth?.uid) throw new HttpsError("unauthenticated", "Worker login is required.");
  const uid = String(request.auth.uid), bookingId = String(request.data?.bookingId || "").trim(), customerId = String(request.data?.customerRegisterId || "").trim();
  if (!bookingId || bookingId.length > 160 || !/^3[0-9]{5,}$/.test(customerId)) throw new HttpsError("invalid-argument", "Enter the customer's registered HireHub ID.");
  const db = getFirestore(), workerRef = db.collection("users").doc(uid), bookingRef = db.collection("workerBookings").doc(bookingId), registryRef = db.collection("hireHubNumericIds").doc(customerId);
  try {
    const outcome = await db.runTransaction(async (tx) => {
      const [workerSnap, bookingSnap, registrySnap] = await Promise.all([tx.get(workerRef), tx.get(bookingRef), tx.get(registryRef)]);
      if (!workerSnap.exists || String(workerSnap.data()?.role || "").toLowerCase() !== "worker" || workerSnap.data()?.active === false) throw new HttpsError("permission-denied", "An active Worker account is required.");
      if (!bookingSnap.exists) throw new HttpsError("not-found", "Booking was not found.");
      if (!registrySnap.exists || String(registrySnap.data()?.role || "").toLowerCase() !== "customer") throw new HttpsError("permission-denied", "Customer Register ID is invalid.");
      const customerUid = String(registrySnap.data()?.uid || "");
      if (!customerUid) throw new HttpsError("permission-denied", "Customer Register ID is invalid.");
      const customerRef = db.collection("users").doc(customerUid), customerSnap = await tx.get(customerRef);
      if (!customerSnap.exists || String(customerSnap.data()?.role || "").toLowerCase() !== "customer") throw new HttpsError("permission-denied", "Customer Register ID is invalid.");
      const customer = customerSnap.data() || {}, booking = bookingSnap.data() || {};
      const owners = [booking.requesterId, booking.customerId, booking.companyId, booking.user, booking.ownerId].filter(Boolean).map(String);
      const customerAliases = [customerUid, customer.uid, customer.displayId, customer.customerId].filter(Boolean).map(String);
      if (!owners.some(owner => customerAliases.includes(owner))) throw new HttpsError("permission-denied", "This Customer ID does not belong to this booking.");
      const acceptedIds = Array.isArray(booking.acceptedWorkerIds) ? booking.acceptedWorkerIds.map(String) : (booking.workerId ? [String(booking.workerId)] : []);
      if (!acceptedIds.includes(uid)) throw new HttpsError("permission-denied", "You have not accepted this booking.");
      if (!["Confirmed", "Partially Filled"].includes(String(booking.status || ""))) throw new HttpsError("failed-precondition", "This booking is not active.");
      if (booking.workStartedAt || booking.workStatus === "In Progress") return { bookingId, workStatus: "In Progress", alreadyStarted: true };
      const now = require("firebase-admin/firestore").FieldValue.serverTimestamp();
      tx.update(bookingRef, { workStatus: "In Progress", workStartedAt: now, workStartedBy: uid, workStartedWithCustomerId: customerId, updatedAt: now });
      tx.set(db.collection("notifications").doc("work_started_" + bookingId + "_" + uid), { actorId: uid, recipientId: customerUid, title: "Work started", message: String(workerSnap.data()?.name || "Your worker") + " verified your registered ID and started the work.", eventType: "work_started", bookingId, createdAt: now, read: false }, { merge: true });
      return { bookingId, workStatus: "In Progress", alreadyStarted: false };
    });
    return outcome;
  } catch (error) { if (error instanceof HttpsError) throw error; console.error("startWorkWithCustomerId failed", { uid, bookingId, message: error?.message || String(error) }); throw new HttpsError("internal", "Could not start the work."); }
});

/**
 * Secure worker booking acceptance. Admin SDK performs the atomic booking + active-lock
 * transaction after verifying the caller's authenticated worker profile.
 */
exports.acceptWorkerBooking = onCall({ region: "asia-south1", memory: "256MiB" }, async (request) => {
  if (!request.auth?.uid) throw new HttpsError("unauthenticated", "Worker login is required.");
  const uid = String(request.auth.uid);
  const bookingId = String(request.data?.bookingId || "").trim();
  if (!bookingId || bookingId.length > 160) throw new HttpsError("invalid-argument", "The booking ID is invalid.");
  const db = getFirestore();
  const userRef = db.collection("users").doc(uid);
  const bookingRef = db.collection("workerBookings").doc(bookingId);
  const lockRef = db.collection("workerActiveBookings").doc(uid);
  let stage = "transaction-start";
  try {
    return await db.runTransaction(async (tx) => {
      stage = "read-worker-profile";
      // Keep transaction reads sequential and complete all reads before any write.
      const userSnap = await tx.get(userRef);
      stage = "read-booking";
      const bookingSnap = await tx.get(bookingRef);
      stage = "read-worker-active-lock";
      const lockSnap = await tx.get(lockRef);
      if (!userSnap.exists || String(userSnap.data()?.role || "").toLowerCase() !== "worker" || userSnap.data()?.active === false) {
        throw new HttpsError("permission-denied", "Only an active worker account can accept work.");
      }
      if (!bookingSnap.exists) throw new HttpsError("not-found", "This booking is no longer available.");
      const b = bookingSnap.data() || {};
      const currentStatus = String(b.status || "Pending").trim().toLowerCase();
      if (!["pending", "partially filled"].includes(currentStatus)) {
        throw new HttpsError("failed-precondition", "All positions for this job are filled, or the booking is closed.");
      }
      if (b.selectedWorkerId && String(b.selectedWorkerId) !== uid) {
        throw new HttpsError("permission-denied", "This booking has been assigned to another worker.");
      }
      const ids = Array.isArray(b.acceptedWorkerIds) ? b.acceptedWorkerIds.map(String) : (b.workerId ? [String(b.workerId)] : []);
      if (ids.includes(uid)) throw new HttpsError("already-exists", "You have already accepted this job.");
      const required = Math.max(1, Number(b.count) || 1);
      if (ids.length >= required) throw new HttpsError("failed-precondition", "All worker positions have been filled.");
      if (lockSnap.exists && String(lockSnap.data()?.bookingId || "") !== bookingId) {
        const oldId = String(lockSnap.data()?.bookingId || "");
        if (oldId) {
          const oldSnap = await tx.get(db.collection("workerBookings").doc(oldId));
          const old = oldSnap.exists ? oldSnap.data() || {} : null;
          const oldIds = Array.isArray(old?.acceptedWorkerIds) ? old.acceptedWorkerIds.map(String) : (old?.workerId ? [String(old.workerId)] : []);
          if (old && ["Pending", "Partially Filled", "Confirmed"].includes(String(old.status || "Pending")) && oldIds.includes(uid)) {
            throw new HttpsError("failed-precondition", "You already have an active booking (" + oldId + "). Complete or cancel that booking before accepting another. GPS refresh is not required to accept work.", { stage: "active-booking-lock", activeBookingId: oldId });
          }
        }
      }
      stage = "prepare-acceptance";
      const acceptedIds = [...ids, uid];
      const acceptedCount = acceptedIds.length;
      const remaining = Math.max(0, required - acceptedCount);
      const status = remaining === 0 ? "Confirmed" : "Partially Filled";
      const oldRoster = Array.isArray(b.acceptedWorkers) ? b.acceptedWorkers : [];
      const roster = ids.map((workerId, index) => ({
        workerId,
        workerName: oldRoster.find(x => x && String(x.workerId) === workerId)?.workerName || (index === 0 ? (b.workerName || "Worker") : "Worker")
      }));
      roster.push({ workerId: uid, workerName: String(userSnap.data()?.name || "Worker") });
      const now = require("firebase-admin/firestore").FieldValue.serverTimestamp();
      stage = "write-booking-and-worker-lock";
      tx.update(bookingRef, {
        count: required, acceptedWorkerIds: acceptedIds, acceptedWorkers: roster,
        acceptedCount, workerId: acceptedIds[0],
        workerName: acceptedCount === 1 ? String(userSnap.data()?.name || "Worker") : (b.workerName || String(userSnap.data()?.name || "Worker")),
        status, acceptedAt: now, updatedAt: now, confirmationMode: "multi-worker-auto-confirm",
        ...(remaining === 0 ? { confirmedAt: now } : {})
      });
      tx.set(lockRef, { workerId: uid, bookingId, createdAt: now, updatedAt: now });
      stage = "transaction-committed";
      return { bookingId, acceptedWorkerIds: acceptedIds, acceptedWorkers: roster, acceptedCount, count: required, status, remaining, workerName: String(userSnap.data()?.name || "Worker") };
    });
  } catch (error) {
    console.error("acceptWorkerBooking failed", { uid, bookingId, stage, code: error?.code || "unknown", message: error?.message || String(error), stack: error?.stack });
    if (error instanceof HttpsError) throw error;
    // Return a safe diagnostic stage to the authenticated app; full stack remains in Cloud Logging.
    throw new HttpsError("internal", "A server error occurred while accepting the booking.", { stage, cause: String(error?.message || error).slice(0, 300) });
  }
});

// Deploy marker: customer registered ID work-start verification callable.



/**
 * Authenticated, non-destructive account deletion request intake.
 * Actual account deletion is deliberately manual after ownership and retention review.
 */
exports.submitAccountDeletionRequest = onCall(
  { region: "asia-south1", memory: "256MiB" },
  async (request) => {
    const uid = String(request.auth?.uid || "");
    if (!uid) throw new HttpsError("unauthenticated", "Please sign in before requesting account deletion.");
    const db = getFirestore();
    const requestRef = db.collection("accountDeletionRequests").doc(uid);
    try {
      return await db.runTransaction(async (tx) => {
        const existing = await tx.get(requestRef);
        if (existing.exists) {
          const current = existing.data() || {};
          if (["pending", "under_review"].includes(String(current.status || "").toLowerCase())) {
            return { requestId: uid, status: current.status, alreadySubmitted: true };
          }
        }
        const now = require("firebase-admin/firestore").FieldValue.serverTimestamp();
        tx.set(requestRef, {
          uid,
          email: typeof request.auth.token?.email === "string" ? request.auth.token.email.slice(0, 254) : "",
          status: "pending",
          source: "authenticated_app",
          requestedAt: now,
          updatedAt: now,
          reviewNote: ""
        });
        return { requestId: uid, status: "pending", alreadySubmitted: false };
      });
    } catch (error) {
      if (error instanceof HttpsError) throw error;
      console.error("submitAccountDeletionRequest failed", { uid, message: error?.message || String(error) });
      throw new HttpsError("internal", "Could not submit the account deletion request. Please try again later.");
    }
  }
);


/**
 * Admin review action for an account deletion request.
 * This records the decision only; it never deletes Auth users or operational records.
 */
exports.reviewAccountDeletionRequest = onCall(
  { region: "asia-south1", memory: "256MiB" },
  async (request) => {
    const adminUid = String(request.auth?.uid || "");
    if (!adminUid) throw new HttpsError("unauthenticated", "Administrator login is required.");
    const targetUid = String(request.data?.userId || "").trim();
    const status = String(request.data?.status || "").trim().toLowerCase();
    const note = String(request.data?.reviewNote || "").trim().slice(0, 1000);
    if (!targetUid || targetUid.length > 128 || !["under_review", "approved", "rejected", "completed"].includes(status)) {
      throw new HttpsError("invalid-argument", "A valid user ID and review status are required.");
    }
    const db = getFirestore();
    try {
      return await db.runTransaction(async (tx) => {
        const adminRef = db.collection("users").doc(adminUid);
        const requestRef = db.collection("accountDeletionRequests").doc(targetUid);
        const [adminSnap, requestSnap] = await Promise.all([tx.get(adminRef), tx.get(requestRef)]);
        const admin = adminSnap.exists ? adminSnap.data() || {} : {};
        if (String(admin.role || "").toLowerCase() !== "admin" ||
            String(admin.adminLevel || "").toLowerCase() !== "super" ||
            admin.active === false) {
          throw new HttpsError("permission-denied", "Super administrator access is required.");
        }
        if (!requestSnap.exists) throw new HttpsError("not-found", "Deletion request was not found.");
        const current = requestSnap.data() || {};
        if (["rejected", "completed"].includes(String(current.status || "").toLowerCase())) {
          throw new HttpsError("failed-precondition", "This deletion request is already closed.");
        }
        const now = require("firebase-admin/firestore").FieldValue.serverTimestamp();
        tx.update(requestRef, {
          status,
          reviewNote: note,
          reviewedBy: adminUid,
          reviewedAt: now,
          updatedAt: now
        });
        return { requestId: targetUid, status, reviewed: true };
      });
    } catch (error) {
      if (error instanceof HttpsError) throw error;
      console.error("reviewAccountDeletionRequest failed", { adminUid, targetUid, message: error?.message || String(error) });
      throw new HttpsError("internal", "Could not update the deletion request review.");
    }
  }
);


// Approved account deletion: remove personal profile/auth/location data while retaining
// booking and payment history with direct personal identifiers scrubbed.
exports.processApprovedAccountDeletion = onCall(
  { region: "asia-south1", memory: "512MiB", timeoutSeconds: 540 },
  async (request) => {
    const adminUid = String(request.auth?.uid || "");
    const targetUid = String(request.data?.userId || "").trim();
    if (!adminUid) throw new HttpsError("unauthenticated", "Super administrator login is required.");
    if (!targetUid || targetUid.length > 128 || targetUid === adminUid) {
      throw new HttpsError("invalid-argument", "A valid target user ID is required.");
    }
    const db = getFirestore();
    const adminSnap = await db.collection("users").doc(adminUid).get();
    const admin = adminSnap.exists ? adminSnap.data() || {} : {};
    if (String(admin.role || "").toLowerCase() !== "admin" ||
        String(admin.adminLevel || "").toLowerCase() !== "super" || admin.active === false) {
      throw new HttpsError("permission-denied", "Super administrator access is required.");
    }
    const requestRef = db.collection("accountDeletionRequests").doc(targetUid);
    const reqSnap = await requestRef.get();
    if (!reqSnap.exists || String(reqSnap.data()?.status || "").toLowerCase() !== "approved") {
      throw new HttpsError("failed-precondition", "Only an approved deletion request can be processed.");
    }
    const tombstone = "deleted_" + require("crypto").createHash("sha256").update(targetUid).digest("hex").slice(0, 16);
    await requestRef.set({ status: "processing", processedBy: adminUid, processingStartedAt: require("firebase-admin/firestore").FieldValue.serverTimestamp(), updatedAt: require("firebase-admin/firestore").FieldValue.serverTimestamp() }, { merge: true });
    try {
      const collections = [
        ["workerBookings", ["requesterId","customerId","companyId","workerId","user","ownerId","workStartedBy","workerCompletedBy","customerConfirmedBy"], ["acceptedWorkerIds"]],
        ["workerPaymentSubmissions", ["customerId","workerId"], []],
        ["jobs", ["ownerId"], []],
        ["applications", ["workerId","employerId"], []],
        ["hireRequirements", ["companyId"], []],
        ["hireAttendance", ["companyId","workerId"], []],
        ["hireLeaveRequests", ["companyId","workerId"], []],
        ["hireSalarySlips", ["companyId","workerId"], []],
        ["hireInvoices", ["companyId"], []],
        ["workerReviews", ["customerId","workerId"], []],
        ["notifications", ["recipientId","actorId"], []]
      ];
      const piiKeys = ["name","workerName","acceptedWorkerName","customerName","companyName","requesterName","contactName","email","phone","mobile","contactNumber","mobileNumber","workerPhone","companyPhone","customerPhone","address","upiId","photoURL","profilePhoto","profileImage","lat","lng","latitude","longitude","liveLocation","fcmToken","fcmTokens","aadhaarLast4","emergencyContact"];
      for (const [collectionName, fields, arrayFields] of collections) {
        const found = new Map();
        for (const field of fields) {
          const snap = await db.collection(collectionName).where(field, "==", targetUid).limit(500).get();
          snap.docs.forEach(doc => found.set(doc.ref.path, doc));
        }
        for (const field of arrayFields) {
          const snap = await db.collection(collectionName).where(field, "array-contains", targetUid).limit(500).get();
          snap.docs.forEach(doc => found.set(doc.ref.path, doc));
        }
        let batch = db.batch(), count = 0;
        for (const doc of found.values()) {
          const data = doc.data(), patch = {};
          for (const field of fields) if (data[field] === targetUid) patch[field] = tombstone;
          for (const field of arrayFields) if (Array.isArray(data[field]) && data[field].includes(targetUid)) patch[field] = data[field].map(v => v === targetUid ? tombstone : v);
          for (const key of piiKeys) if (key in data) patch[key] = db.FieldValue ? db.FieldValue.delete() : require("firebase-admin/firestore").FieldValue.delete();
          patch.accountAnonymized = true;
          patch.accountAnonymizedAt = require("firebase-admin/firestore").FieldValue.serverTimestamp();
          batch.update(doc.ref, patch);
          count++;
          if (count % 400 === 0) { await batch.commit(); batch = db.batch(); }
        }
        if (count % 400) await batch.commit();
      }
      // Remove direct profile, public listing, GPS and active booking lock.
      const userRef = db.collection("users").doc(targetUid);
      const userSnap = await userRef.get();
      const numericIds = await db.collection("hireHubNumericIds").where("uid", "==", targetUid).get();
      const cleanup = db.batch();
      cleanup.delete(db.collection("workerPublicProfiles").doc(targetUid));
      cleanup.delete(db.collection("locations").doc(targetUid));
      cleanup.delete(db.collection("workerActiveBookings").doc(targetUid));
      numericIds.docs.forEach(doc => cleanup.delete(doc.ref));
      
      await cleanup.commit();
      if (userSnap.exists) await db.recursiveDelete(userRef);
      // Delete user-owned uploaded media before marking the request complete.
      const bucket = getStorage().bucket();
      for (const prefix of ["workerAssets/" + targetUid + "/", "profilePhotos/" + targetUid + "/"]) {
        await bucket.deleteFiles({ prefix, force: true });
      }
      await getAuth().deleteUser(targetUid).catch(async err => {
        if (err?.code !== "auth/user-not-found") throw err;
      });
      await requestRef.set({
        uid: tombstone, email: "", status: "completed", completedAt: require("firebase-admin/firestore").FieldValue.serverTimestamp(),
        updatedAt: require("firebase-admin/firestore").FieldValue.serverTimestamp(), retainedRecords: "Booking and payment history retained with direct personal identifiers removed."
      }, { merge: true });
      return { userId: tombstone, status: "completed", recordsRetained: true };
    } catch (error) {
      await requestRef.set({ status: "approved", processingError: String(error?.message || error).slice(0, 500), updatedAt: require("firebase-admin/firestore").FieldValue.serverTimestamp() }, { merge: true }).catch(() => {});
      console.error("processApprovedAccountDeletion failed", { targetUid, adminUid, message: error?.message || String(error) });
      if (error instanceof HttpsError) throw error;
      throw new HttpsError("internal", "Account deletion did not finish. The request remains approved so an administrator can retry.");
    }
  }
);



// Admin-controlled Refer & Earn. Wallet changes are server-only and auditable.
const referralCrypto = require("crypto");
function referralCodeFor(uid){return "NH"+referralCrypto.createHash("sha256").update(String(uid)).digest("hex").slice(0,8).toUpperCase();}
async function requireHireHubUser(request){
 const uid=String(request.auth?.uid||"");if(!uid)throw new HttpsError("unauthenticated","Please sign in.");
 const db=getFirestore(),snap=await db.collection("users").doc(uid).get();
 if(!snap.exists||snap.data()?.active===false||!["worker","company","customer","admin"].includes(snap.data()?.role))throw new HttpsError("permission-denied","Active HireHub account required.");
 return {db,uid,user:snap.data()};
}
async function requireHireHubSuperAdmin(db,uid){
 const snap=await db.collection("users").doc(uid).get(),u=snap.data()||{};
 if(!snap.exists||u.role!=="admin"||u.adminLevel!=="super"||u.active===false)throw new HttpsError("permission-denied","Super Admin access required.");
}
exports.getHireHubReferralInfo=onCall({region:"asia-south1"},async request=>{
 const {db,uid,user}=await requireHireHubUser(request);
 if(user.role==="admin")throw new HttpsError("permission-denied","Referral accounts are for customers, workers and companies.");
 try{
  const code=referralCodeFor(uid),codeRef=db.collection("hireHubReferralCodes").doc(code);
  const existing=await codeRef.get();
  if(existing.exists&&existing.data()?.uid!==uid)throw new HttpsError("already-exists","Referral code collision. Contact support.");
  if(!existing.exists)await codeRef.create({uid,role:user.role,createdAt:require("firebase-admin/firestore").FieldValue.serverTimestamp()});
  const [refs,walletSnap]=await Promise.all([
   db.collection("hireHubReferrals").where("referrerUid","==",uid).limit(100).get(),
   db.collection("hireHubReferralWallets").doc(uid).get()
  ]);
  return {code,referrals:refs.docs.map(d=>({referredUid:d.id,...d.data(),referredName:d.data().referredName||"New member"})),wallet:walletSnap.exists?walletSnap.data():{available:0,pending:0,paid:0}};
 }catch(error){
  console.error("getHireHubReferralInfo failed",{uid,code:error?.code,message:error?.message,stack:error?.stack});
  if(error instanceof HttpsError)throw error;
  throw new HttpsError("internal","Referral account could not be loaded. Please retry or contact support.");
 }
});
exports.applyHireHubReferral=onCall({region:"asia-south1"},async request=>{
 const {db,uid,user}=await requireHireHubUser(request);if(user.role==="admin")throw new HttpsError("permission-denied","Admin accounts cannot apply referrals.");
 const code=String(request.data?.code||"").trim().toUpperCase();if(!/^NH[A-F0-9]{8}$/.test(code))throw new HttpsError("invalid-argument","Enter a valid HireHub referral code.");
 const codeSnap=await db.collection("hireHubReferralCodes").doc(code).get();if(!codeSnap.exists)throw new HttpsError("not-found","Referral code not found.");
 const referrerUid=String(codeSnap.data()?.uid||"");if(!referrerUid||referrerUid===uid)throw new HttpsError("failed-precondition","Self-referrals are not allowed.");
 const ref=db.collection("hireHubReferrals").doc(uid);
 await db.runTransaction(async tx=>{const existing=await tx.get(ref);if(existing.exists)throw new HttpsError("already-exists","A referral code has already been applied to this account.");tx.create(ref,{referrerUid,referredUid:uid,referredName:String(user.name||"").slice(0,100),role:user.role,status:"pending_qualification",rewardAmount:0,createdAt:require("firebase-admin/firestore").FieldValue.serverTimestamp()});});
 return {status:"pending_qualification"};
});
exports.requestHireHubReferralPayout=onCall({region:"asia-south1"},async request=>{
 const {db,uid,user}=await requireHireHubUser(request);if(user.role==="admin")throw new HttpsError("permission-denied","Not available for Admin accounts.");
 const amount=Number(request.data?.amount),upiId=String(request.data?.upiId||"").trim();
 if(!Number.isFinite(amount)||amount<1||amount>100000)throw new HttpsError("invalid-argument","Enter a payout amount between ₹1 and ₹100,000.");
 if(!/^[A-Za-z0-9._-]{2,256}@[A-Za-z0-9.-]{2,64}$/.test(upiId))throw new HttpsError("invalid-argument","Enter a valid UPI ID.");
 const wallet=db.collection("hireHubReferralWallets").doc(uid),payout=db.collection("hireHubReferralPayouts").doc();
 await db.runTransaction(async tx=>{const s=await tx.get(wallet),w=s.data()||{available:0,pending:0,paid:0};if(Number(w.available||0)<amount)throw new HttpsError("failed-precondition","Insufficient available wallet balance.");tx.set(wallet,{available:Number(w.available||0)-amount,pending:Number(w.pending||0)+amount,paid:Number(w.paid||0),updatedAt:require("firebase-admin/firestore").FieldValue.serverTimestamp()},{merge:true});tx.create(payout,{uid,userName:String(user.name||"").slice(0,100),amount,upiId,status:"pending",createdAt:require("firebase-admin/firestore").FieldValue.serverTimestamp()});});
 return {status:"pending",payoutId:payout.id};
});
exports.adminGetHireHubReferralQueue=onCall({region:"asia-south1"},async request=>{
 const {db,uid}=await requireHireHubUser(request);await requireHireHubSuperAdmin(db,uid);
 const [r,p]=await Promise.all([db.collection("hireHubReferrals").where("status","==","pending_qualification").limit(200).get(),db.collection("hireHubReferralPayouts").where("status","==","pending").limit(200).get()]);
 return {referrals:r.docs.map(d=>({referredUid:d.id,...d.data()})),payouts:p.docs.map(d=>({id:d.id,...d.data()}))};
});
exports.adminApproveHireHubReferral=onCall({region:"asia-south1"},async request=>{
 const {db,uid}=await requireHireHubUser(request);await requireHireHubSuperAdmin(db,uid);
 const referredUid=String(request.data?.referredUid||""),amount=Number(request.data?.amount),note=String(request.data?.note||"").trim();
 if(!referredUid||!Number.isFinite(amount)||amount<=0||amount>100000||note.length<3||note.length>500)throw new HttpsError("invalid-argument","Valid user, reward amount and review note are required.");
 const ref=db.collection("hireHubReferrals").doc(referredUid);
 await db.runTransaction(async tx=>{const s=await tx.get(ref);if(!s.exists||s.data()?.status!=="pending_qualification")throw new HttpsError("failed-precondition","Referral is not awaiting review.");const r=s.data(),wallet=db.collection("hireHubReferralWallets").doc(String(r.referrerUid));const w=await tx.get(wallet),v=w.data()||{available:0,pending:0,paid:0};tx.set(wallet,{available:Number(v.available||0)+amount,pending:Number(v.pending||0),paid:Number(v.paid||0),updatedAt:require("firebase-admin/firestore").FieldValue.serverTimestamp()},{merge:true});tx.update(ref,{status:"approved",rewardAmount:amount,reviewNote:note,reviewedBy:uid,reviewedAt:require("firebase-admin/firestore").FieldValue.serverTimestamp()});tx.create(db.collection("hireHubReferralLedger").doc(),{uid:r.referrerUid,referredUid,amount,type:"referral_reward",createdAt:require("firebase-admin/firestore").FieldValue.serverTimestamp(),approvedBy:uid});});
 return {status:"approved",amount};
});
exports.adminReviewHireHubPayout=onCall({region:"asia-south1"},async request=>{
 const {db,uid}=await requireHireHubUser(request);await requireHireHubSuperAdmin(db,uid);
 const payoutId=String(request.data?.payoutId||""),decision=String(request.data?.decision||""),utr=String(request.data?.utr||"").trim(),note=String(request.data?.note||"").trim();
 if(!payoutId||!["paid","rejected"].includes(decision)||(decision==="paid"&&utr.length<6)||(decision==="rejected"&&note.length<3))throw new HttpsError("invalid-argument","Payout decision requires a UTR or rejection reason.");
 const ref=db.collection("hireHubReferralPayouts").doc(payoutId);
 await db.runTransaction(async tx=>{const s=await tx.get(ref);if(!s.exists||s.data()?.status!=="pending")throw new HttpsError("failed-precondition","Payout is not pending.");const p=s.data(),wallet=db.collection("hireHubReferralWallets").doc(String(p.uid)),w=await tx.get(wallet),v=w.data()||{available:0,pending:0,paid:0};const pending=Math.max(0,Number(v.pending||0)-Number(p.amount||0));tx.set(wallet,{available:Number(v.available||0)+(decision==="rejected"?Number(p.amount||0):0),pending,paid:Number(v.paid||0)+(decision==="paid"?Number(p.amount||0):0),updatedAt:require("firebase-admin/firestore").FieldValue.serverTimestamp()},{merge:true});tx.update(ref,{status:decision,utr:decision==="paid"?utr:"",reviewNote:decision==="rejected"?note:"",reviewedBy:uid,reviewedAt:require("firebase-admin/firestore").FieldValue.serverTimestamp()});});
 return {status:decision};
});


// NEXVADORAQ Marketplace Gemini AI Agriculture callable.
const marketplaceAiPrompts = {
 disease: "Screen crop symptoms for possible causes. Give cautious possibilities and safe next steps; do not prescribe pesticide dosage. Recommend local KVK/agriculture officer confirmation.",
 quality: "Review supplied commodity details for visible quality concerns. Clearly state this is not certified grading or laboratory testing.",
 moisture: "Interpret calibrated moisture-meter readings and storage context. Never infer moisture from an image.",
 price: "Compare only supplied market prices, dates, grades and units. Never invent live mandi prices; disclose when no verified live data is provided.",
 export: "Give a preliminary export checklist for the product and destination. Ask the user to verify current rules with DGFT, customs and destination authorities.",
 crop: "Give cautious crop suitability guidance from soil, water, season and location inputs. State missing information and recommend local agronomy verification.",
 yield: "Give a rough yield estimate range from supplied field inputs, stating assumptions and uncertainty. Never guarantee yield.",
 matching: "Analyse buyer-seller match criteria only from supplied details. Do not claim to have searched live listings.",
 description: "Write a factual B2B product description using only supplied information. Never invent certifications, origin, grade or stock.",
 profit: "Calculate estimated cultivation cost, revenue and profit from supplied figures. Show assumptions and arithmetic; do not invent missing values."
};
exports.runMarketplaceAgricultureAI = onCall(
 { region: "asia-south1", memory: "256MiB", timeoutSeconds: 60, secrets: [GEMINI_API_KEY], enforceAppCheck: true },
 async (request) => {
  if (!request.auth?.uid) throw new HttpsError("unauthenticated", "Please sign in.");
  const feature = String(request.data?.feature || "");
  const input = String(request.data?.input || "").trim();
  if (!Object.prototype.hasOwnProperty.call(marketplaceAiPrompts, feature)) throw new HttpsError("invalid-argument", "Invalid AI feature.");
  if (input.length < 5 || input.length > 1800) throw new HttpsError("invalid-argument", "Enter 5 to 1,800 characters.");
  const db = getFirestore(), uid = request.auth.uid, day = new Date().toISOString().slice(0,10);
  const usageRef = db.collection("marketplaceAiUsage").doc(uid + "_" + day);
  await db.runTransaction(async tx => {
   const snap = await tx.get(usageRef), count = Number(snap.data()?.count || 0);
   if (count >= 20) throw new HttpsError("resource-exhausted", "Daily AI limit reached.");
   tx.set(usageRef, { uid, day, count: count + 1, updatedAt: require("firebase-admin/firestore").FieldValue.serverTimestamp() }, { merge: true });
  });
  const key = GEMINI_API_KEY.value();
  if (!key) throw new HttpsError("failed-precondition", "Gemini API secret is not configured.");
  const prompt = marketplaceAiPrompts[feature] + "\n\nUser details:\n" + input + "\n\nRespond clearly and practically. Separate facts from assumptions. Do not fabricate live data or official approvals.";
  let response;
  try {
   response = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({ model: "gemini-4-hydrogen", input: prompt, store: false })
   });
  } catch (e) {
   console.error("Gemini network error", e?.message);
   throw new HttpsError("unavailable", "Gemini service unavailable.");
  }
  if (!response.ok) {
   const detail = (await response.text()).slice(0,400);
   console.error("Gemini API returned", response.status, detail);
   if (response.status === 401 || response.status === 403) throw new HttpsError("failed-precondition", "Gemini API credentials or project access need attention.");
   if (response.status === 429) throw new HttpsError("resource-exhausted", "Gemini quota reached.");
   throw new HttpsError("unavailable", "Gemini request failed.");
  }
  const data = await response.json(), parts = [];
  for (const step of (Array.isArray(data.steps) ? data.steps : [])) {
   for (const part of (Array.isArray(step.content) ? step.content : [])) if (typeof part.text === "string") parts.push(part.text);
  }
  const answer = String(data.output_text || parts.join("\n")).trim();
  if (!answer) throw new HttpsError("internal", "Gemini returned an empty response.");
  return { answer: answer.slice(0,8000), model: "gemini-4-hydrogen" };
 }
);
// Deployment trigger: Marketplace Gemini callable is included in the Firebase deploy allowlist.
// Deployment trigger: Secret Manager API enablement is handled by Firebase deploy workflow.

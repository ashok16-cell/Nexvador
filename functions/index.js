const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { onDocumentCreated, onDocumentUpdated } = require("firebase-functions/v2/firestore");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const { getMessaging } = require("firebase-admin/messaging");

initializeApp();

exports.sendHireHubPush = onDocumentCreated(
  { document: "notifications/{notificationId}", region: "asia-south1" },
  async (event) => {
    const notification = event.data?.data();
    if (!notification?.recipientId) return;
    const db = getFirestore();
    const userRef = db.collection("users").doc(String(notification.recipientId));
    const userSnap = await userRef.get();
    if (!userSnap.exists) return;
    const user = userSnap.data() || {};
    const tokens = [...new Set([
      ...(Array.isArray(user.fcmTokens) ? user.fcmTokens : []),
      ...(typeof user.fcmToken === "string" ? [user.fcmToken] : [])
    ].filter((token) => typeof token === "string" && token.length > 20))];
    if (!tokens.length) return;

    const message = {
      tokens,
      notification: {
        title: String(notification.title || "NEXVADORAQ HireHub").slice(0, 120),
        body: String(notification.message || "ನಿಮಗೆ ಹೊಸ ಮಾಹಿತಿ ಬಂದಿದೆ.").slice(0, 300)
      },
      data: {
        notificationId: String(event.params.notificationId),
        eventType: String(notification.eventType || "hirehub_update"),
        jobId: String(notification.jobId || ""),
        bookingId: String(notification.bookingId || "")
      },
      android: {
        priority: "high",
        notification: { channelId: "default", sound: "default" }
      }
    };
    const result = await getMessaging().sendEachForMulticast(message);
    const invalidTokens = [];
    result.responses.forEach((response, index) => {
      if (!response.success && [
        "messaging/registration-token-not-registered",
        "messaging/invalid-registration-token"
      ].includes(response.error?.code)) invalidTokens.push(tokens[index]);
    });
    if (invalidTokens.length) {
      const remaining = tokens.filter((token) => !invalidTokens.includes(token));
      await userRef.set({
        fcmTokens: remaining,
        ...(user.fcmToken && invalidTokens.includes(user.fcmToken) ? { fcmToken: "" } : {})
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



/** Customer-only endpoint to issue a short-lived work-start OTP. */
exports.getCustomerWorkStartOtp = onCall({ region: "asia-south1", memory: "256MiB" }, async (request) => {
  if (!request.auth?.uid) throw new HttpsError("unauthenticated", "Customer login is required.");
  const uid = String(request.auth.uid), bookingId = String(request.data?.bookingId || "").trim();
  if (!bookingId || bookingId.length > 160) throw new HttpsError("invalid-argument", "Booking ID is invalid.");
  const db = getFirestore(), userRef = db.collection("users").doc(uid), bookingRef = db.collection("workerBookings").doc(bookingId);
  const crypto = require("crypto");
  try {
    return await db.runTransaction(async (tx) => {
      const [userSnap, bookingSnap] = await Promise.all([tx.get(userRef), tx.get(bookingRef)]);
      if (!userSnap.exists || !bookingSnap.exists) throw new HttpsError("not-found", "Customer profile or booking was not found.");
      const user = userSnap.data() || {};
      if (!["customer", "company"].includes(String(user.role || "").toLowerCase()) || user.active === false) throw new HttpsError("permission-denied", "An active Customer or Company account is required.");
      const booking = bookingSnap.data() || {};
      const accountIds = [uid, user.uid, user.displayId, user.customerId, user.companyId].filter(v => v != null && String(v).trim()).map(v => String(v).trim());
      const owners = [booking.requesterId, booking.customerId, booking.companyId, booking.user, booking.ownerId].filter(v => v != null && String(v).trim()).map(v => String(v).trim());
      if (!owners.some(v => accountIds.includes(v))) throw new HttpsError("permission-denied", "This booking does not belong to your account.");
      const workers = Array.isArray(booking.acceptedWorkerIds) ? booking.acceptedWorkerIds.map(String) : (booking.workerId ? [String(booking.workerId)] : []);
      if (!workers.length || !["Confirmed", "Partially Filled"].includes(String(booking.status || ""))) throw new HttpsError("failed-precondition", "A worker must accept this booking before an OTP can be issued.");
      if (booking.workStartedAt || booking.workStatus === "In Progress") throw new HttpsError("failed-precondition", "Work has already started.");
      const otp = String(crypto.randomInt(0, 1000000)).padStart(6, "0");
      const now = Date.now(), FieldValue = require("firebase-admin/firestore").FieldValue, Timestamp = require("firebase-admin/firestore").Timestamp;
      tx.update(bookingRef, { workStartOtpHash: crypto.createHash("sha256").update(bookingId + ":" + otp).digest("hex"), workStartOtpExpiresAt: Timestamp.fromMillis(now + 15 * 60 * 1000), workStartOtpAttempts: 0, workStartOtpIssuedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
      return { bookingId, otp, expiresInMinutes: 15 };
    });
  } catch (error) { if (error instanceof HttpsError) throw error; console.error("getCustomerWorkStartOtp failed", { uid, bookingId, message: error?.message || String(error) }); throw new HttpsError("internal", "Could not generate the work-start OTP."); }
});

/** Worker starts the job only after entering the OTP shown by the customer. */
exports.startWorkWithCustomerOtp = onCall({ region: "asia-south1", memory: "256MiB" }, async (request) => {
  if (!request.auth?.uid) throw new HttpsError("unauthenticated", "Worker login is required.");
  const uid = String(request.auth.uid), bookingId = String(request.data?.bookingId || "").trim(), otp = String(request.data?.otp || "").trim();
  if (!bookingId || bookingId.length > 160 || !/^\\d{6}$/.test(otp)) throw new HttpsError("invalid-argument", "Enter the six-digit customer OTP.");
  const db = getFirestore(), userRef = db.collection("users").doc(uid), bookingRef = db.collection("workerBookings").doc(bookingId), crypto = require("crypto");
  try {
    const outcome = await db.runTransaction(async (tx) => {
      const [userSnap, bookingSnap] = await Promise.all([tx.get(userRef), tx.get(bookingRef)]);
      if (!userSnap.exists || String(userSnap.data()?.role || "").toLowerCase() !== "worker" || userSnap.data()?.active === false) throw new HttpsError("permission-denied", "An active Worker account is required.");
      if (!bookingSnap.exists) throw new HttpsError("not-found", "Booking was not found.");
      const b = bookingSnap.data() || {}, ids = Array.isArray(b.acceptedWorkerIds) ? b.acceptedWorkerIds.map(String) : (b.workerId ? [String(b.workerId)] : []);
      if (!ids.includes(uid)) throw new HttpsError("permission-denied", "You have not accepted this booking.");
      if (!["Confirmed", "Partially Filled"].includes(String(b.status || ""))) throw new HttpsError("failed-precondition", "This booking is not active.");
      if (b.workStartedAt || b.workStatus === "In Progress") return { bookingId, workStatus: "In Progress", alreadyStarted: true };
      const attempts = Number(b.workStartOtpAttempts || 0), expiry = b.workStartOtpExpiresAt?.toMillis ? b.workStartOtpExpiresAt.toMillis() : 0;
      if (attempts >= 5) throw new HttpsError("resource-exhausted", "Too many incorrect OTP attempts. Ask the customer to generate a new OTP.");
      const expected = String(b.workStartOtpHash || ""), actual = crypto.createHash("sha256").update(bookingId + ":" + otp).digest("hex");
      if (!expected || !expiry || Date.now() > expiry || actual !== expected) {
        tx.update(bookingRef, { workStartOtpAttempts: attempts + 1, updatedAt: require("firebase-admin/firestore").FieldValue.serverTimestamp() });
        return { invalidOtp: true };
      }
      const now = require("firebase-admin/firestore").FieldValue.serverTimestamp();
      tx.update(bookingRef, { workStatus: "In Progress", workStartedAt: now, workStartedBy: uid, workStartOtpHash: require("firebase-admin/firestore").FieldValue.delete(), workStartOtpExpiresAt: require("firebase-admin/firestore").FieldValue.delete(), workStartOtpAttempts: 0, updatedAt: now });
      const customerId = String(b.requesterId || b.customerId || b.companyId || "");
      if (customerId) tx.set(db.collection("notifications").doc("work_started_" + bookingId + "_" + uid), { actorId: uid, recipientId: customerId, title: "Work started", message: String(userSnap.data()?.name || "Your worker") + " verified your OTP and started the work.", eventType: "work_started", bookingId, createdAt: now, read: false }, { merge: true });
      return { bookingId, workStatus: "In Progress", alreadyStarted: false };
    });
    if (outcome?.invalidOtp) throw new HttpsError("permission-denied", "OTP is incorrect or expired. Ask the customer for a new OTP.");
    return outcome;
  } catch (error) { if (error instanceof HttpsError) throw error; console.error("startWorkWithCustomerOtp failed", { uid, bookingId, message: error?.message || String(error) }); throw new HttpsError("internal", "Could not start the work."); }
});

/**
 * Secure worker booking acceptance. Admin SDK performs the atomic booking + active-lock
 * transaction after verifying the caller's authenticated worker profile.
 */
exports.acceptWorkerBooking = onCall({ region: "asia-south1", memory: "256MiB" }, async (request) => {
  if (!request.auth?.uid) throw new HttpsError("unauthenticated", "Worker login ಅಗತ್ಯ.");
  const uid = String(request.auth.uid);
  const bookingId = String(request.data?.bookingId || "").trim();
  if (!bookingId || bookingId.length > 160) throw new HttpsError("invalid-argument", "Booking ID ಸರಿಯಾಗಿಲ್ಲ.");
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
        throw new HttpsError("permission-denied", "ಸಕ್ರಿಯ Worker account ಮಾತ್ರ ಕೆಲಸ ಸ್ವೀಕರಿಸಬಹುದು.");
      }
      if (!bookingSnap.exists) throw new HttpsError("not-found", "ಕೆಲಸದ Booking ಲಭ್ಯವಿಲ್ಲ.");
      const b = bookingSnap.data() || {};
      const currentStatus = String(b.status || "Pending").trim().toLowerCase();
      if (!["pending", "partially filled"].includes(currentStatus)) {
        throw new HttpsError("failed-precondition", "ಈ ಕೆಲಸದ ಎಲ್ಲಾ ಸ್ಥಾನಗಳು ಈಗಾಗಲೇ ತುಂಬಿವೆ ಅಥವಾ Booking ಮುಚ್ಚಲಾಗಿದೆ.");
      }
      if (b.selectedWorkerId && String(b.selectedWorkerId) !== uid) {
        throw new HttpsError("permission-denied", "ಈ Booking ಬೇರೆ Worker‌ಗೆ ಆಯ್ಕೆಯಾಗಿದೆ.");
      }
      const ids = Array.isArray(b.acceptedWorkerIds) ? b.acceptedWorkerIds.map(String) : (b.workerId ? [String(b.workerId)] : []);
      if (ids.includes(uid)) throw new HttpsError("already-exists", "ನೀವು ಈಗಾಗಲೇ ಈ ಕೆಲಸವನ್ನು ಸ್ವೀಕರಿಸಿದ್ದೀರಿ.");
      const required = Math.max(1, Number(b.count) || 1);
      if (ids.length >= required) throw new HttpsError("failed-precondition", "ಎಲ್ಲಾ Worker ಸ್ಥಾನಗಳು ತುಂಬಿವೆ.");
      if (lockSnap.exists && String(lockSnap.data()?.bookingId || "") !== bookingId) {
        const oldId = String(lockSnap.data()?.bookingId || "");
        if (oldId) {
          const oldSnap = await tx.get(db.collection("workerBookings").doc(oldId));
          const old = oldSnap.exists ? oldSnap.data() || {} : null;
          const oldIds = Array.isArray(old?.acceptedWorkerIds) ? old.acceptedWorkerIds.map(String) : (old?.workerId ? [String(old.workerId)] : []);
          if (old && ["Pending", "Partially Filled", "Confirmed"].includes(String(old.status || "Pending")) && oldIds.includes(uid)) {
            throw new HttpsError("failed-precondition", "ನೀವು ಈಗಾಗಲೇ ಮತ್ತೊಂದು Booking ಸ್ವೀಕರಿಸಿದ್ದೀರಿ (" + oldId + "). ಅದನ್ನು Completed, Rejected ಅಥವಾ Cancelled ಮಾಡಿದ ನಂತರ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.");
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
    throw new HttpsError("internal", "Booking ಸ್ವೀಕರಿಸುವಾಗ ಸರ್ವರ್ ದೋಷ ಉಂಟಾಗಿದೆ.", { stage, cause: String(error?.message || error).slice(0, 300) });
  }
});

# HireHub Data Safety — Developer Verification Worksheet

> This is an internal worksheet, not a completed Google Play Data Safety declaration. The developer must verify the final release APK/AAB, Firebase configuration, SDK behavior and actual operational practices before submitting.

## Data types visible in the current application source

| Play Console data area | Evidence in app source / policy | Verify before declaration |
|---|---|---|
| Personal info: name, email, phone | User profile and Firebase Authentication | Whether each field is required/optional and collected from every role |
| Personal info: address/location | City, state, area, pincode, address; location and GPS features | Whether precise location is collected, when it is collected, and whether background collection is active |
| Personal info: other info | Age, gender, emergency contact, Aadhaar last four digits, UPI ID | Confirm which fields are enabled in the released build and whether they are optional |
| Photos and videos | Profile photos and booking/support images in Firebase Storage | Confirm all upload entry points and retention |
| App activity | Job listings, applications, bookings, reviews, support tickets, messages, attendance/leave/salary records | Confirm each data flow and whether any record is shared with other users |
| App info and performance | Firebase services and technical diagnostics visible in source/dependencies | Inspect final SDK inventory and crash/diagnostic collection |
| Device or other IDs | Firebase Auth UID and FCM registration tokens | Confirm token lifecycle and deletion behavior |
| Location | Nearby jobs, worker availability and active booking tracking | Confirm foreground/background behavior and permission declarations |

## Sharing and processing
- The source and Privacy Policy describe sharing selected profile, job, booking and location information with relevant HireHub users.
- Firebase Authentication, Cloud Firestore, Firebase Storage and Firebase Cloud Messaging are used.
- Confirm Firebase project settings, processors, retention, access controls and whether any additional SDKs transmit data.

## Security and deletion
- Review Firestore and Storage security rules for the exact release.
- Confirm transport encryption and Firebase provider protections.
- The public deletion page currently opens a prefilled email request. It does not automatically delete the account or all associated data.
- Do not declare deletion as fully automated until the backend deletion workflow is implemented, deployed and tested end-to-end.
- Document any legally retained booking, payment, dispute or fraud-prevention records and the applicable retention period.

## Required release checks
1. Inspect the exact release AAB and enumerate all bundled SDKs.
2. Test each account role (worker, customer, company, admin) and record all data created.
3. Test location permission denied, while-in-use and background behavior.
4. Test profile photo, complaint image and booking image upload paths.
5. Test account deletion and confirm Auth, Firestore, Storage and notification-token cleanup.
6. Complete Play Console Data Safety answers based on verified behavior, not this worksheet.

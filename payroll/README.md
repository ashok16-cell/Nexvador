# NEXVADORAQ Payroll – Powered by Maruthi Enterprises

Separate Payroll workspace prototype for the existing Nexvador repository.

## Current prototype
- Separate `payroll/` folder; does not replace or edit HireHub.
- Dashboard navigation: Overview, Employees, Attendance, Salary Calculator, Payroll Runs, PF/ESI Reports.
- Demo-only employee rows and client-side illustrative salary calculation.
- Role selector is a visual prototype only; it does not authenticate or enforce permissions.
- No real employee records, statutory filing, payslip issuance, bank payment, or live Firebase connection.

## Selected hosting
Planned subdomain: `payroll.nexvadoraq.com`.

## Before production
1. Create a separate Firebase Hosting site/target for Payroll (do not point it at HireHub's `worker-app` public directory).
2. Add and verify the DNS record for `payroll.nexvadoraq.com` in Firebase Hosting.
3. Configure Firebase Authentication, Firestore, Storage and Cloud Functions.
4. Implement server-enforced roles and tenant isolation; never trust the visual role selector or client-side filters.
5. Store statutory rules with effective dates and validate PF wage ceilings, EPS allocation, ESI eligibility/wage ceiling, Karnataka PT, TDS and OT rules with qualified payroll/compliance review.
6. Add maker-checker approvals, payroll locking, immutable audit logs, secure payslip generation and backup.
7. Test with synthetic data before importing any employee personal or bank details.

## Deployment note
This branch is not deployed. The current page is a front-end prototype only. Hosting and DNS setup require access to the Firebase project and domain DNS account.

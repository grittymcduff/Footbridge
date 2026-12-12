# Footbridge data retention policy

Version 1.0 · December 8, 2026 · Part of the written security program (`security-program.md`)

**Principle:** keep information only as long as the family uses it, and delete it when they ask.

| Information | Kept for | How it's removed |
|---|---|---|
| Care information (encrypted) | Until the team owner deletes it or removes the person from Footbridge | Deleted right away from the live database |
| A child's messages and replies | 90 days | Removed automatically by the app (`pruneKidMsgs` in `state.js`) |
| Activity history | Last 40 entries per person | Older entries are dropped automatically |
| Documents | Until removed | Deleted from the server once the undo window has passed (a few seconds) |
| Account (sign-in ID, email, name) | Until the person deletes their account | "Delete my account" removes it right away, with memberships, devices, push registrations and consent records |
| Consent records | Until the account is deleted | Deleted with the account |
| Sign-in links | 15 minutes | Removed when used or expired |
| Scheduled reminders | Until sent | Removed when sent, or after 1 day if they can't be delivered |
| Removed devices and their keys | Until removed | Deleted right away |
| Database recovery history (Cloudflare D1 Time Travel) | Up to 30 days (Workers Paid; 7 days on the Free plan) | Expires automatically; used only to recover from a mistake or failure |
| Request logs (Cloudflare) | Cloudflare's standard log retention | Expire automatically |
| Support email that includes personal information | 30 days after the request is resolved | Deleted by the program coordinator |

**Requests from families:**
- Answer deletion and access requests within 45 days.
- Most can be done in the app right away.
- For a child, the parent can view, change or delete anything at any time. Deleting the child's
  profile stops all further collection.

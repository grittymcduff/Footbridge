# Footbridge written information security program

Version 1.0 · Adopted December 8, 2026 · Review every 12 months, and after any breach or major change

This program covers all personal information Footbridge handles. It includes the children's
information security program required by the amended COPPA Rule (16 CFR 312.8), and it is the
basis for meeting the FTC Health Breach Notification Rule (16 CFR 318) and Connecticut's data
privacy and safeguards laws.

> Draft for review with a privacy lawyer before public launch.

## 1. Who is responsible

- **Program coordinator:** Timothy Cronin, owner and operator of Footbridge
  (hello@footbridgecare.com). Responsible for carrying out, reviewing and updating this program.
- Footbridge has no employees or contractors today. Before anyone else gets access to production
  systems, source code with secrets, or support requests that include personal information, they
  must:
  - agree in writing to keep it confidential (required by Connecticut for consumer health data)
  - be added to the access list in section 5

## 2. What information is held, and where

| Information | Where | Readable by Footbridge? |
|---|---|---|
| Care information: medicines, appointments, contacts, notes, messages, children's chores, goals and messages | Cloudflare D1 (`circle_data`) | No. Encrypted on family devices with AES-256-GCM before upload |
| Documents (insurance cards and other files) | Cloudflare D1 (`docs`) | No. Each file has its own key |
| Encryption keys | `keyring`, each wrapped for a specific device's public key | No |
| Account: sign-in provider ID, email, display name | `users` | Yes |
| Team membership: who is on which team, role, sections they can see | `members`, `invites` | Yes. No health details |
| Consent records: which adult agreed to what, which version, when | `consents` | Yes. Nothing about a child |
| Device and push-notification registrations | `devices`, `push_subs` | Yes: device label and push address |
| Scheduled reminders | `push_queue` | No. Encrypted for the receiving browser |
| Sign-in links | `email_tokens` | Stored hashed; expire in 15 minutes |
| Request logs | Cloudflare | Standard web logs only |

**Children's information** is held only inside the encrypted care information. It is never
readable by Footbridge and never shared with third parties.

## 3. Risk assessment

Reviewed at each annual review and before major features.

| Risk | Likelihood | Impact | Main safeguards |
|---|---|---|---|
| Server or database break-in | Low | Low for care info, which can't be read; Medium for account emails | End-to-end encryption; least data in readable form |
| Lost or stolen phone that is signed in | Medium | Medium | Device list with remote removal; key rotation when someone is removed; kid screens locked with a parent PIN |
| Someone removed from a team keeps access | Medium | Medium | New keys for each section on removal; old keys can't open new data |
| Owner's GitHub or Cloudflare account taken over | Low | High: could ship malicious code | Two-factor sign-in on both (required, see section 4); tests before deploy; deploy token limited to Workers |
| Malicious script on the site | Low | High | Content-Security-Policy; no third-party scripts except Google and Apple sign-in; no trackers or ads |
| Mistaken deletion or corruption | Medium | Medium | Database recovery history (30 days); undo window on deletes |
| Push or text services reading reminders | n/a | n/a | Push messages are encrypted end to end. Text and phone reminders are not built; the privacy policy will be updated before they are |
| Child data collected without a parent's consent | Low | High | Consent step required to add a child; recorded server-side; prompt for older child profiles |

## 4. Safeguards

**Technical**

- End-to-end encryption:
  - care information uses AES-256-GCM, with a separate key for each section (core, care, docs, money)
  - each device has its own P-256 key pair, and its private key can't be exported
  - section keys are wrapped for each approved device
  - a new device must be approved by comparing a code on a device that's already trusted
- Key rotation when someone loses access. Recovery codes are shown once and never stored readable.
- HTTPS only. The session cookie is `HttpOnly`, `Secure` and `SameSite=Lax`.
- Content-Security-Policy limits scripts to the site itself and the Google and Apple sign-in
  libraries. Fonts are self-hosted. There are no analytics or advertising tools.
- Server checks:
  - every request checks the person's team role and which sections they can see
  - health data can't be saved before consent is recorded
  - size limits are enforced
- Automated tests run on every push and must pass before deploying. They cover encryption, access
  rules, key rotation, device approval, accessibility and Spanish.

**Administrative**

- Two-factor sign-in is required on the GitHub, Cloudflare, Google Cloud (sign-in) and Epic
  developer accounts.
- Deploy credentials:
  - stored only as GitHub repository secrets
  - the Cloudflare token is limited to the Edit Workers template
  - tokens are rotated yearly, or right away if exposure is suspected
- Production data is never copied to personal machines. Testing uses the demo and local
  databases.
- Support requests that include personal information are answered and then deleted from email
  within 30 days.

**Vendors (service providers)**

| Vendor | Role | Sees readable personal info? |
|---|---|---|
| Cloudflare | Hosting, database, logs | Account and membership data; care data only encrypted |
| GitHub | Source code and deploys | No personal information |
| Google / Apple | Optional sign-in | Only that the person signed in to Footbridge |
| Browser push services (Apple, Google, Mozilla) | Deliver notifications | No. Payloads are encrypted |
| Epic (when connected) | Patient-directed record import | The patient's own request |

Before adding a vendor that would see readable personal information, review its security and
privacy terms. Make sure it can only use the data to provide its service to Footbridge. Update the
privacy policy before go-live.

## 5. Access list

| Person | Access | Since |
|---|---|---|
| Timothy Cronin | GitHub admin, Cloudflare admin, Google Cloud, Epic developer account | 2026 |

## 6. Children's information (COPPA)

- Children don't have accounts. A parent or guardian adds them and must give consent first. The
  consent is recorded (`consents`, kind `child`) with the adult's ID, the notice version and the
  time.
- Only what the app needs is collected (see the children's privacy notice). No location, photos,
  voice, contacts or email address.
- Retention: children's messages are removed after 90 days. Everything else is kept until the
  parent deletes it (see `data-retention.md`).
- Children's information is never shared outside the child's care team or used for any other
  purpose.

## 7. Incidents

Follow `breach-response.md`.

## 8. Review log

| Date | What changed | By |
|---|---|---|
| 2026-12-08 | Program adopted | T. Cronin |

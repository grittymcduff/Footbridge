# Footbridge breach response plan

Version 1.0 · December 8, 2026 · Part of the written security program (`security-program.md`)

> Confirm deadlines and wording with a lawyer when a breach happens. The rules below are a
> starting point, not legal advice.

## 1. Spot it

Signs to take seriously:
- unexpected deploys or GitHub activity
- Cloudflare security alerts
- strange database activity
- a report from a user or researcher (hello@footbridgecare.com)
- a lost device reported by a family

Write down the time you learned of it. The notice deadlines below count from the day a breach is
discovered.

## 2. Contain it (first hours)

- Revoke and replace any exposed credential:
  - the Cloudflare API token (GitHub secret)
  - GitHub tokens
  - VAPID push keys (`settings` table)
  - the session secret, if one exists; deleting all sessions signs everyone out
- If code may be compromised:
  - pause deploys by turning off the GitHub Actions workflow
  - roll back to a known-good version (Cloudflare → Workers → Deployments)
- If a family's device is lost, they remove it under Devices. Removing a device rotates the keys
  automatically.
- Keep evidence: export logs, note the timeline, and don't wipe anything needed to understand what
  happened.

## 3. Assess it (within days)

Answer these questions:

1. **What was exposed?** Care information and documents are encrypted on family devices, and
   Footbridge never holds the keys. Encrypted data alone is **not** "unsecured" under the FTC Health
   Breach Notification Rule. Readable data is account emails and names, team memberships, device
   labels and consent records.
2. **Were keys exposed?** For example, malicious code shipped to browsers could read data as it's
   decrypted. If so, treat all affected teams' care information as exposed.
3. **Whose data, and where do they live?** This decides which state laws apply.
4. **Were children's records involved?**

## 4. Notify

| Who | When | Rule |
|---|---|---|
| Affected people (for a child, the parent) | Without unreasonable delay, and no later than 60 calendar days after discovery | FTC Health Breach Notification Rule; most state laws |
| FTC, if 500 or more people | At the same time as notifying people | FTC HBNR (online form) |
| FTC, if fewer than 500 people | Within 60 days after the end of the calendar year (annual log) | FTC HBNR |
| Prominent media in a state, if 500 or more residents of that state | Within 60 days | FTC HBNR |
| Connecticut residents and the CT Attorney General | Without unreasonable delay, and no later than 60 days | Conn. Gen. Stat. § 36a-701b |
| Other states' residents and officials | Per each state's law | State breach laws |

**The notice to people:**
- send it by email, plus the in-app banner
- use plain language
- include:
  - what happened, and when it happened and was found
  - what information was involved
  - what Footbridge is doing
  - what they can do, such as removing old devices, making a new recovery code, and watching for
    phishing
  - how to reach Footbridge

## 5. Fix and learn

- Fix the cause.
- Add a test that would have caught it.
- Update `security-program.md`: the risk table and the review log.
- Keep a record of the incident and the notices for at least 3 years.

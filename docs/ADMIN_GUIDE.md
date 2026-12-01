# CUAgain administrator guide

Administrators see **Admin** in the navigation. Only a **super administrator** can promote or demote people.

> The golden rule: **nobody receives an item until the claim is approved and the handover is confirmed** in the
> system, with the person's school ID checked in front of you.

## Where things are

Administrators have their own dashboard, separate from the student portal. The left menu groups pages as Manage (Overview, Users, Reports, Claims, Handover), Review (Feedback, Abuse reports) and Monitor (Activity, Errors, Analytics). Use **Student portal** or **Back to website** at the bottom to leave.

## Roles

| Role | Can do |
| --- | --- |
| Student, staff, teacher | Report, browse, claim, message |
| Administrator | Everything in Admin except changing roles |
| Super administrator | Everything, plus change roles |

You cannot review (approve or reject) your **own** claim, and you cannot confirm your own handover.

## The screens

| Screen | What it is for |
| --- | --- |
| **Overview** | Counts and things waiting for you (pending claims, open abuse reports, failed emails) |
| **Users** | Search people, **Suspend** or **Restore** an account, **Change role** (super admin) |
| **Reports** | Hide a report, change its status, mark a **duplicate** of another report |
| **Claims** | Review claims (below) |
| **Handover** | Scan or type a QR code to confirm a collection |
| **Feedback** | Ratings and comments after handovers, with recurring issues |
| **Abuse** | Reports about messages, users and listings; resolve them with a note |
| **Activity** | The record of important actions (who did what, when) |
| **Errors** | Problems caught by the app. Mark them investigating, resolved or ignored |
| **Analytics** | Reports and recoveries over time |

## Reviewing a claim

1. Open **Claims** and a pending claim. Read the explanation and open the evidence.
2. Compare with the **held-back detail** from the finder's report (colour, marks, contents).
3. Choose one: **Under review**, **More information required** (write exactly what you need), **Approve**, or **Reject**
   (write a reason; the claimant sees it).
4. Never ask for passwords or full ID numbers in notes.

Photos of ID-type items are never public. Treat evidence as confidential and do not copy it elsewhere.

## Handing over an item

1. The claimant comes with their **school ID** and the QR code (or tells you the link).
2. **Admin, Handover**: scan the QR with a phone camera (it opens the right page after you sign in), or paste the code.
3. Check the name shown against the school ID. If it does not match, **do not confirm**.
4. Press **Confirm handover**. The code stops working and the claim becomes **Completed**.

You can also mark a claim as handed over from the claim page.

## Moderation

- **Hide** a report that breaks the rules (spam, private details). Hidden reports disappear for everyone except administrators and the person who wrote them.
- **Suspend** an account for abuse. A suspended person cannot post, claim or message. **Restore** later if appropriate.
- Always write a clear note. It goes into **Activity**.

## Emails

Emails are queued and sent through Brevo. If **Overview** shows failed emails, check the Brevo key and sender
(`docs/PHASE6_EMAIL_SETUP.md`). In-app notifications still work.

## Routine

- Daily: check **Claims** and **Abuse**.
- Weekly: scan **Errors** and **Feedback**; take a backup (`docs/BACKUP_RECOVERY.md`).
- After each term: review the administrator list in **Users** and remove access that is no longer needed.

## Reported messages

Open **Reported messages** in the admin menu. Each card shows the message as it was reported, who sent it (with email and how many reports they have), who reported it, the reason, and whether the message is still visible. Use **Start review** to mark that you are looking at it, **Remove message** to hide a community chat message (private messages cannot be removed by admins; resolve or act on the account instead), **Mark resolved** or **Dismiss** to close it, each with an optional note. Closed reports move to the **Handled** tab. Reports about people are under **People**.

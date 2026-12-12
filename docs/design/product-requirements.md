# Family Story — MVP Product Requirements Document

**Status:** Product specification for developer handoff  
**Scope:** MVP  
**Implementation note:** This document is intentionally implementation-neutral. The current client direction is React Native with Expo and TypeScript (A-01); this PRD makes no architectural, API, database, or code-level recommendations.

## 1. Product Overview and Vision

Family Story makes it easy for loved ones to record themselves reading public-domain children's books or telling a personal story and place those video Stories on a child's Bookshelf. A parent can then watch those Stories with their child whenever they choose.

The product is not a video-file manager. It is a personal, digital collection of stories: a way for grandparents, relatives, and family friends to feel present in a child's life even when they cannot be there in person.

**Core value proposition:** *A story from someone you love, whenever you need it.*

The product should make this feel effortless:

> Pick a book or story prompt → record a Story → add it to a child's Bookshelf → watch together.

## 2. Problem and Opportunity

Families often live apart. Live calls can create connection, but require everyone to be available at the same time. Recorded readings are more flexible, yet large video files are difficult to send, receive, organize, and replay—especially for loved ones who are less comfortable with technology.

Current workarounds include video calls, text or email attachments, shared cloud folders, and generic video-sharing services. They require coordination or make users think about files, storage, links, and downloads rather than the child and the story.

The opportunity is to create a purpose-built, warm, low-friction experience that turns a recording into a lasting keepsake in a child's collection.

## 3. Goals

### Primary MVP goals

- Let a Parent create a Bookshelf for a child without creating an account for the child.
- Let a Parent invite loved ones to become Readers for one or more Bookshelves.
- Let a Reader complete a book-reading or personal-story recording flow with confidence, even if they are not technically experienced.
- Let a Parent and child easily discover and watch Stories.
- Make recordings feel personal and safe, not like fragile files that can be lost.
- Support multiple children and shared Stories without making the family manage duplicate videos.

### Product principles

1. **Optimize for memories, not media management.** People should think about children, loved ones, books, and Family Story—not uploads, files, permissions, or databases.
2. **Make the next action obvious.** Especially for a first-time or less technical Reader, the experience should plainly answer what to do next.
3. **Teach rather than control.** Offer helpful recording guidance, but do not impose rigid framing or orientation rules.
4. **Protect the work people have done.** Once a recording is saved as a durable draft and reaches review, an upload failure or later app interruption must not lose it. Before that save point, recovery is best effort; a force-quit during active capture is not guaranteed to recover.
5. **Keep the child at the center.** The visual and language hierarchy is child → Bookshelf → book → loved one.
6. **Keep roles contextual.** A single person may be a Parent for one Bookshelf and a Reader for another; they should not have to select a permanent global role.
7. **Prefer simple, warm language.** Avoid technical vocabulary in user-facing experiences.

## 4. Target Users

### Parent

A parent or guardian who creates and manages a child's Bookshelf. The Parent wants an easy place to collect and watch recordings with their child.

### Reader

A grandparent, relative, friend, or a Parent who records Stories. Readers may be less comfortable with technology and need a reassuring, guided experience.

### Child

The intended recipient of the Stories. In MVP, a child has no account and watches using a Parent's account/device.

## 5. Terminology

Use these terms consistently in product copy, designs, and requirements.

| Term | Meaning |
|---|---|
| **Family Story** | The product name. Write the product name as two words, with a capital F and a capital S. |
| **Your Library** | The collection of Bookshelves a person can access. |
| **Bookshelf** | One child's collection of Stories, e.g., **Bitsy's Bookshelf**. |
| **Story** | One completed recording of a Reader: either a reading of a public-domain book or a personal story. |
| **Reader** | A person who is allowed to add Stories to a specific Bookshelf. |
| **Parent** | A person who owns and manages a Bookshelf. |
| **Book** | The public-domain children's book associated with a Book Reading Story. |

Avoid calling Stories “videos,” “files,” “uploads,” or “content” in normal customer-facing copy unless clarity requires it.

## 6. MVP Scope

### Included

- Optional short Reader note to the listener at draft review (see §9.14; shipped in PR #39).
- Optional Reader-given Story title at draft review (see §9.14; decided 2026-10-15; built in PRs #51 and #59).

- Account creation, sign-in, and a basic personal profile.
- Parent creation of a child and that child's Bookshelf.
- Optional child photo/avatar and optional Reader profile image.
- Your Library with access to one or more Bookshelves.
- Parent invitation of Readers by email, including invitations to multiple Bookshelves (decided by Jake, 2026-10-15; phone invitations are not in the initial scope).
- Invitation acceptance for new and existing accounts.
- Reader and Parent Story creation: choose a Story type, then choose a public-domain book or personal-story prompt, record, review, and add a Story.
- Public-domain book search and manual public-domain book entry. For MVP, search covers the curated public-domain collection bundled with the app; Open Library search (P-02) is **deferred from MVP** (DRIFT-13) (Jake, 2026-10-31, as relayed by Cid; merged in #79).
- Personal-story prompts with an option to record without a prompt.
- Bookshelf browsing, Story playback, and next-Story navigation.
- Parent management of Readers and Stories.
- Parent sharing of an existing Story to another of their Bookshelves.
- Parent notifications when a Story is successfully added: **deferred from MVP, not built** (§12; DRIFT-13) (Jake, 2026-10-31, as relayed by Cid; merged in #79).
- Resilient upload states and retry behavior that preserve the original recording.

### Explicit non-goals for MVP

- Live video calling or group calls.
- Child accounts or child log-in.
- Public feeds, public discovery, social sharing, comments, reactions, or in-app messaging.
- Video editing, filters, music, trimming, or replacement/editing of a submitted Story (exceptions: the owning Reader may edit the Story title (Jake, 2026-10-15) and the listener note (Jake, 2026-10-17); Parents can edit neither on a Story someone else recorded. A Parent who recorded a Story themselves is that Story's owning Reader for these edits (DRIFT-21) (Jake, 2026-10-31, as relayed by Cid; merged in #79)).
- Favorites, playlists, recommendations, analytics for families, or advanced search/sorting.
- Offline viewing/downloads.
- Barcode scanning, automatic book recognition, book recommendations, or a copyrighted-book catalog.
- Automatic access to future Bookshelves when a Parent adds another child.
- Complex family trees, family groups, or household management.
- Payments, subscriptions, or monetization.

## 7. Information Architecture

**Unified capability-driven experience (decided by Jake, 2026-12-07):** There is no separate "Parent mode" or "Reader mode." Every signed-in person uses the same Bookshelf-first layout, and per-Bookshelf management controls (`Readers`, child settings, inviting) appear only on Bookshelves that person owns.

```text
Your Library
  ├─ Account & Settings (top-right profile medallion — Profile, Your Children, + Add a Child, Sign out)
  ├─ Bookshelves (grouped under "Your Children" and "Reading For" when a person has both)
  │   └─ Bitsy's Bookshelf
  │       ├─ Stories (all Stories on shelves you own; your own Stories on shelves you were invited to)
  │       │   └─ Story Player
  │       ├─ Readers (owner only)
  │       │   ├─ Stories from this Reader (filtered)
  │       │   └─ Invite a Reader
  │       ├─ Child Settings gear (owner only)
  │       └─ Record a Story
  ├─ Record a Story
  └─ + Add a Child (available to every signed-in account)
```

Your Library is the cross-child starting point. Every Bookshelf renders as the same Bookshelf card on a shelf ledge. When navigating within a Bookshelf, “Next Story” means the next Story available in that same Bookshelf—not the next Story in the entire Library.

## 8. Core User Journeys

### 8.1 Parent sets up Bitsy's Bookshelf

1. Parent opens the app and creates or signs into an account.
2. Parent is asked: **Who is this Bookshelf for?**
3. Parent enters **Bitsy** and may add a photo/avatar.
4. Parent creates **Bitsy's Bookshelf**.
5. The Parent lands on the empty Bookshelf and can record their own first Story or invite a Reader.

### 8.2 Parent invites a loved one

1. Parent opens Bitsy's Bookshelf → Readers → invite action.
2. Parent enters the loved one's name and email address. **Decided (Jake, 2026-10-15):** MVP invitations are email-only.
3. Parent selects Bitsy's Bookshelf and may select additional existing Bookshelves.
4. Parent sends the invitation.
5. The invitee opens the invitation, signs in or creates an account, and accepts.
6. The accepted Bookshelf or Bookshelves appear in Your Library.

### 8.3 Reader records a Story

1. Reader opens Bitsy's Bookshelf (or chooses it from Your Library when multiple Bookshelves are available).
2. Reader chooses **Record a Story**.
3. Reader chooses **Read a Book** or **Tell a Story**.
4. For a Book Reading, Reader chooses or searches the public-domain book collection; if it is not found, they may enter an eligible public-domain book manually. For a Personal Story, Reader selects an optional prompt or records freely.
5. Reader goes straight to recording setup; recipient Bookshelves are chosen at review (§9.11, §9.14; Jake, 2026-10-17).
6. Reader sees a brief recording setup/tips screen and starts recording.
7. A three-second countdown begins.
8. Reader records, may pause, stop, or switch camera, then confirms they are finished.
9. Reader reviews the Story, watches it if desired, and either records again or adds it to Bitsy's Bookshelf.
10. While the Story is added, the review screen stays in place (progress screens are deferred from MVP; §9.15, DRIFT-08).
11. On completion, the Story opens in the Story Player on Bitsy’s Bookshelf. (The success screen **Your Story is on Bitsy's Bookshelf! ❤️** with **Done** is deferred from MVP; DRIFT-08 (Jake, 2026-10-31, as relayed by Cid; merged in #79).)

### 8.4 Parent and Bitsy watch a Story

1. Parent opens Your Library → Bitsy's Bookshelf.
2. Parent taps a Story card.
3. The Story Player opens with a prominent Play action.
4. Parent and Bitsy watch; at the end, they can play the next Story or return to the Bookshelf.

### 8.5 Parent adds a second child and reuses Stories

1. Parent selects **Add a Child** from Your Library and creates Jack's Bookshelf.
2. The Parent sees a success prompt with options to add existing Stories from Bitsy's Bookshelf, invite someone to read to Jack, or do this later.
3. If adding existing Stories, the Parent selects eligible Stories. Stories already on Jack's Bookshelf are not selectable again.
4. Added Stories become available on Jack's Bookshelf without creating duplicate Stories.

## 9. Screen Inventory and UX Requirements

### 9.1 Welcome and account access

**Purpose:** Communicate the emotional promise quickly and let a person create an account or sign in.

**Required copy:**

> **Stories from the people who love them.**  
> Fill a Bookshelf with Stories from family and friends, wherever they are.

Actions: **Create an Account**, **Log In**.

### 9.2 Create first Bookshelf

**Purpose:** Help a new Parent create the first child-specific collection.

Heading: **Who is this Bookshelf for?**

Inputs:

- Child's name (required)
- Photo/avatar (optional)

Primary action: **Create Bookshelf**.

### 9.3 Your Library

**Purpose:** Show all Bookshelves the current person owns or can read to, in one unified Bookshelf-first layout (decided by Jake, 2026-12-07).

- Top-right **Account & Settings** profile medallion gives every signed-in person access to profile editing, sign out, and any children they manage.
- Every Bookshelf renders as a Bookshelf card showing the child's medallion and name:
  - Shelves you own show full Story and Reader counts (e.g., `12 Stories · 5 Readers`).
  - Shelves you were invited to read to show your own Story count (e.g., `3 Stories by you` or `Ready for your first Story`).
- When a person has both owned and invited Bookshelves, they group under **Your Children** and **Reading For**. When only one group exists, Bookshelves appear directly without extra section headers.
- Primary action: **Record a Story**. Every signed-in person can also tap **+ Add a Child** to create a Bookshelf of their own.

### 9.4 Bookshelf — Stories

**Purpose:** Be the central, personal home for one child's Stories (unified layout, decided by Jake, 2026-12-07).

Header:

> **Bitsy's Bookshelf**  
> *Stories from loved ones* (when you own this Bookshelf) or *Your Stories for Bitsy* (when you are an invited Reader)

There are no tabs: the Bookshelf screen shows its Stories. Management controls appear contextually only when you own the Bookshelf: a **Readers** link button (when the Readers feature flag is on; LIB-07) and a child-settings gear icon.

Book Reading Story cards must use the book cover as the main visual when available, not a video thumbnail. Personal Story cards use a warm fallback visual treatment with a story-type badge. Owned Bookshelf Story cards show:

- Book cover from the book source, when available
- Book title or Personal Story title
- Reader profile image
- Reader name, e.g., **Read by Grandma**
- Date as secondary information

On a Bookshelf you were invited to read to, Story cards show only your own Stories (title, date, and story-type badge — no “Read by …” line, because you are the Recorder). Invited Readers must not browse Stories made by other Readers.

Stories display newest first. No sorting or filtering is required for MVP.

Primary action (unified for everyone): **Record a Story**. It opens the recording flow with this Bookshelf preselected.

#### Empty Bookshelf — approved copy

Owner view:

> **Bitsy's Bookshelf is waiting for its first Story. ❤️**  
> Start with a Story of your own, or invite someone special to read to Bitsy.

Primary: **Record a Story**  
Secondary: **Invite Someone to Read to Bitsy**

Invited Reader view:

> **A Story from you would make Bitsy's Bookshelf even more special. ❤️**

Primary: **Record a Story**

### 9.5 Bookshelf — Readers

**Purpose:** Let the Parent see and manage people who can add Stories to this specific Bookshelf.

Supporting copy:

> The people who can add Stories to Bitsy's Bookshelf.

Each active Reader row shows the Reader’s name and status, their Story count (“1 Story” or “[N] Stories”), and two actions: **View Stories** and **Remove Reader**. **View Stories** opens the Bookshelf filtered to that Reader’s Stories, under the heading **Stories from this Reader**. **Remove Reader** asks inline: “Remove [name]? They will immediately lose access to this Bookshelf and their past Stories here.” with **Keep Reader** and **Remove Reader**. There is no separate Reader details screen in MVP; a details screen is **deferred from MVP** (DRIFT-05c) (Jake, 2026-10-31, as relayed by Cid; merged in #79).

The prominent action is **Invite a Reader**.

Empty state:

> **Who's reading to Bitsy?**  
> Invite family and friends to add their own Stories.

Action: **Invite a Reader**.

### 9.6 Invite a Reader

**Purpose:** Let a Parent invite a loved one to one or more selected Bookshelves.

Required copy:

> **Invite a loved one to read a Story to Bitsy**  
> Add someone special to Bitsy's Bookshelf.

Fields:

- Name
- Email
- Bookshelves: Bitsy and any other existing child Bookshelves
- **Select All** when multiple Bookshelves exist

Primary action: **Send Invitation**.

Use “read to Bitsy,” never “read for Bitsy.”

### 9.7 Invitation acceptance

For a recipient with an account:

> **You've been invited to be a Reader! ❤️**

Actions: **Accept Invitation** and **Decline Invitation** (the app asks “Are you sure you want to decline this invitation?” before declining; `apps/app/src/app/auth/callback.tsx:528`).

**Privacy rule:** No child or Bookshelf name appears anywhere before the server records acceptance. This applies to the invitation email (subject, body, sender display name and sender address), the auth callback and confirm screens, link previews and page metadata, and logs, the invitation ledger and staging. Before acceptance, this screen shows neither the child's name nor the Bookshelf name. Validating an invitation token never reveals a child or Bookshelf name; only acceptance the server has recorded does. **Decided (Cid, 2026-10-28, under Jake's delegation "You make those calls" at 10:02 AM ET as relayed by Cid; pending Jake's merge of PR #78); privacy scope per Freya's #78 review, 2026-10-28.**

Shareable child invite links are a later Parent Settings path. The link token stays in the URL fragment. If the app is not installed, the public landing page may show whether the link is valid, but it must not reveal the inviter's name, child's name, Bookshelf name, or any photo before acceptance. This applies even when the token is valid. The URL itself never contains names, photos, or the token as a query parameter. Email invitations also reveal neither the child nor the Bookshelf before acceptance. `EXPO_PUBLIC_READERS=on` gates Reader management and invite links. Expo Go local demo auth can review Parent Settings, and accepting a real link needs hosted sign-in.

For a new person, accepting continues through account creation before adding the Bookshelf. On success:

> **You're ready to read to {child}! ❤️**

`{child}` is the child's name, shown only after the server records acceptance (for example, “You're ready to read to Bitsy! ❤️”). Primary action: **Record a Story**, with secondary **Open Bookshelf** (or **Go to Your Library** when multiple Bookshelves were accepted).

**As built (`apps/app/src/app/auth/callback.tsx`):** Pre-acceptance shows “You’ve been invited to be a Reader! ❤️” with **Accept Invitation** and **Decline Invitation** (confirming before declining, revealing neither child nor Bookshelf). On acceptance, it shows “You’re ready to read to {child}! ❤️” (or “You’re ready to read! ❤️” when multiple Bookshelves apply) with primary **Record a Story** and secondary **Open Bookshelf** / **Go to Your Library**.

### 9.8 Choose Story Type

**Purpose:** Let the Reader choose the kind of keepsake they want to make.

Heading: **What would you like to share?**

Actions:

- **Read a Book** — Record yourself reading a public-domain book.
- **Tell a Story** — Share a personal memory, family story, or message for the child.

### 9.9 Choose a Book

**Purpose:** Capture the book before recording starts.

Heading: **Find your book** or **What book are you reading?**

The Reader can search and choose a result from the supported public-domain collection, displaying book cover, title, and author. For MVP the collection is a curated set of public-domain books bundled with the app, searched on the device (“Search the public-domain books available in this app.”; with no match, “No matching books in the public-domain collection.”). Open Library search (P-02) is **deferred from MVP, not built** (DRIFT-13) (Jake, 2026-10-31, as relayed by Cid; merged in #79). If unavailable:

> **Can't find your public-domain book?**  
> **Enter it manually**

Manual entry fields:

- Book title (required)
- Author (optional)
- Confirmation that the Reader believes the book is public domain (required)

Primary action: **Continue**.

### 9.10 Tell a Story

**Purpose:** Help a loved one share a personal keepsake without requiring a book.

Heading: **What story would you like to tell?**

The Reader can record freely or select an optional, low-pressure prompt. Example prompts:

- **A favorite memory with Bitsy**
- **Something that made you smile today**
- **A story about when you were little**
- **A message for a hard day**

This screen has no title field. It says “A Story title is optional and can be added after recording.” The Reader can add the optional title on the review screen (§9.14) or later on the Story page (DRIFT-16) (Jake, 2026-10-31, as relayed by Cid; merged in #79). The primary action is **Continue**.

### 9.11 Choose recipient Bookshelves

**Purpose:** Let the Reader decide which Bookshelf or Bookshelves the Story goes to (decided by Jake, 2026-10-17, relayed by Zidane).

The record flow decides the recipients. A multi-select Bookshelf picker appears on the review screen (§9.14), including when recording started from a specific Bookshelf. There is no recipient step before recording.

> **Which Bookshelves should this Story go to?**  
> *Choose at least one Bookshelf.*

- The picker lists every Bookshelf the person may record to (§10.2): those where they are an active Reader and, for a Parent, their own children's Bookshelves. Each shows the child's name.
- When recording started from a Bookshelf, that Bookshelf is preselected (**Assumption (logged)**). From a general entry point nothing is preselected.
- At least one Bookshelf is required; the add action stays disabled until one is chosen.
- With exactly one eligible Bookshelf, the picker still appears with that Bookshelf preselected (**Assumption (logged)**).
- Picks are saved with the draft and restored on relaunch and recovery.
- Linking happens only at publish: the Story is linked to every picked Bookshelf when it is added, never before. Restore keeps the Story's existing Bookshelf links. **Recently Deleted is built in PR #79, per Freya’s design:** Your Library shows creator-deleted Stories with their trimmed title, days remaining, and a Restore action in hosted and local modes (§10.6).
- One Story is linked to every picked Bookshelf; media is never duplicated (§10.5).

### 9.12 Recording setup and first-time tips

**Purpose:** Make a Reader feel ready without adding a mandatory lesson.

Heading:

> **Ready for story time?**

Guidance:

For a Book Reading:

> Hold your book however feels natural. We recommend turning your phone sideways so Bitsy can see both you and the pages.

For a Personal Story:

> Find a cozy spot and share it however feels natural. Bitsy will love seeing and hearing you.

Front camera is the default. Show an option to switch camera. Landscape is recommended, never required. The app supports portrait and landscape and is never locked to one orientation, except during an active recording take: while a take records, the screen holds the orientation the take started in, where the device supports it, and it unlocks between takes. **Decided (Cid, 2026-10-28, under Jake's delegation "You make those calls" at 10:02 AM ET as relayed by Cid; pending Jake's merge of PR #78).** For a Book Reading in portrait, show a dismissible tip:

> **Tip: Turn your phone sideways so the book and your face are easier to see.**

Primary action: **Start Recording**.

An optional help view, shown only to first-time recorders (or available later from help), may use:

> **A few tips for recording**
> **Turn your phone sideways** — Landscape makes it easier to see you and the book.  
> **Hold the book naturally** — Don't worry about keeping it perfectly framed.  
> **Find a cozy, well-lit spot** — Natural light works beautifully.  
> **Find somewhere quiet** — Your voice is the most important part.  
> **Most importantly, be yourself.** Bitsy will love hearing your voice.

Action: **Got it — let's read!**

### 9.13 Recording

**Purpose:** Let the Reader make the Story with minimal distraction.

On Start Recording, show a three-second countdown before capture begins. The recording screen must clearly indicate an active recording, for example **● Recording**, with an elapsed timer.

Required controls:

- Pause
- Stop
- Switch camera (available during recording)

Recording guidance is permissive: during a Book Reading, the Reader can naturally show their face, move the book, turn pages, and switch their attention between the camera and book. During a Personal Story, the Reader can speak naturally without framing rules.

If Stop is tapped, ask:

> **Finish your Story?**

Actions: **Keep Recording** and **Finish Story**.

If the Reader attempts to leave while recording, warn:

> **You're still recording**  
> Are you sure you want to leave?

Actions: **Keep Recording**, **Leave Recording**. Choosing to leave requires a second confirmation:

> **Discard this Story?**

Actions: **Cancel**, **Discard**.

**Draft expiry (A-06, Jake, 2026-10-15):** an unsent draft, including a recorded one, expires 14 days after it was created. From day 11 (3 days before), the owning Reader sees “This draft will be deleted in {n} days. Finish your Story to keep it.” (“This draft will be deleted tomorrow. Finish your Story to keep it.” on the last day) with **Finish Story**, and the draft row shows “Deleted in {n} days” / “Deleted tomorrow”. Copy updated 2026-10-31 (approved by Jake, as relayed by Cid; merged in #79). Restored drafts never auto-expire; the pending take and drafts touched in the last 10 minutes are protected. See the [behavior spec](../plan/decisions.md#a-06-draft-expiry-behavior-spec).

### 9.14 Review and re-record

**Purpose:** Give the Reader a final, low-pressure check before a Story becomes a keepsake.

Heading (**deferred from MVP, not built**; DRIFT-08 (Jake, 2026-10-31, as relayed by Cid; merged in #79)):

> **Your Story is ready!**

**As built for MVP:** the review stays under the **Record a Story** heading, with the status line “Your Story is saved on this phone.” (after an interrupted recording, “Your Story is still here.”; on web, where recording is not offered, “Your sample Story is ready to finish.”). The preview plays inline with standard player controls.

Show a preview and the selected Story details plus recipients, e.g., **The Tale of Peter Rabbit** / *For Bitsy*, or **A story about when I was little** / *For Bitsy and Jack*. The multi-select Bookshelf picker from §9.11 appears here. With one Bookshelf picked, the add action reads **Add to Bitsy's Bookshelf**; with several, **Add to [N] Bookshelves** (**Assumption (logged)**).

**Optional note to the listener (PR #39):** On the review screen, the Reader may add an optional short note addressed to the child/listener (for example “Note to Bitsy”). Cap at 280 characters; an empty note is omitted. Anyone who can watch the Story on that Bookshelf can see the note on a device that holds it; while notes are local-only (P-10), that is only the device where it was written. When present, show it on Story details and in the Player as a note from the Reader (for example “A note from Grandma”). Deleting the Story removes the note. Notes are family content: do not log note text.

**Editing the note after publishing (Jake, 2026-10-17 12:32 PM ET, relayed by Zidane):** the owning Reader can edit the listener note after the Story is published, on the Story details page. This is a second narrow exception to the rule that submitted Stories can't be edited, alongside title editing. Same 280-character cap. Only the Reader who recorded the Story can edit it, and only while they have an active Reader relationship to a Bookshelf where the Story is available (a removed Reader cannot edit until re-invited), as with titles. **Parents cannot edit notes or titles on a Story someone else recorded.** A Parent who recorded a Story themselves is its owning Reader and can edit its title and note under the same rules (DRIFT-21) (Jake, 2026-10-31, as relayed by Cid; merged in #79). Clearing the note removes it. Privacy is unchanged: note text never goes in logs. A later note edit does not re-notify the Parent (**Assumption (logged)**). Notes stay local-only for now (as #59 implements it): note text is stored only on the device and never leaves it: no sync, the Supabase publish payload never contains note text, and the existing `stories.note` cloud column is always written as null. In hosted mode, people on other devices, including Parents, do not see the note. Copy: label **Note to your listener (optional)**; placeholder **Add a note for this Story**; counter **[count]/280**; button **Save note** / **Saving…**; success **Note saved**; failure **We couldn’t save this note. Try again.**; for anyone who isn't the owning Reader, read-only with **Only the Reader who recorded this Story can change its note.**

**Optional Story title (Jake, 2026-10-15, relayed by Zidane):** On the same review screen, above the note, the Reader may give the Story an optional title. See [decisions](../plan/decisions.md#story-title-behavior-spec) and Roadmap 14.

- **Field copy:** label **Story title (optional)**; placeholder **Give your Story a name**. Light-only, per the Watercolor Garden v1 rule.
- **Prefill:** none. The §9.10 screen has no title field, so a new Story's title field starts empty (a resumed draft keeps the title saved with it) (DRIFT-16) (Jake, 2026-10-31, as relayed by Cid; merged in #79). The earlier prefill assumption no longer applies.
- **Max length:** 60 characters; trim leading/trailing spaces; an empty or all-space title counts as no title.
- **Default when there is no title (Freya, 2026-10-16; PRD aligned by Garnet):** a Book Reading shows the Book title; a Personal Story shows its prompt when one was chosen; otherwise **Untitled Story**. The default is display-only and is never saved as the title.
- **Display:** when present, the Reader's title is the card and Player heading in place of the Book title or default; a Book Reading still shows its book cover and Book title as secondary text (**Assumption (logged)**). The Parent notification (deferred from MVP, §12) would use the title when present.
- **Editing (Jake, 2026-10-15, relayed by Zidane):** the owning Reader can edit the title at any time: at review, and after the Story is added. This is a narrow exception to the rule that submitted Stories can't be edited (§10.2); the listener note is the only other editable field (P-10, Jake, 2026-10-17); nothing else about a submitted Story becomes editable. After submission, the Reader edits it inline on the Story page, below the Player (**Story title (optional)** and **Save title**); there is no Edit title menu on the card. The same field, limit, and default rules apply, and clearing it restores the default (as built in PRs #51 and #59). Parents and other Readers cannot edit it; a removed Reader cannot edit until re-invited. A Parent who recorded the Story themselves is its owning Reader and can edit it, but only while they can still record to a Bookshelf where the Story is available (DRIFT-21) (Jake, 2026-10-31, as relayed by Cid; merged in #79).
- **Visibility:** anyone who can watch the Story on that Bookshelf sees the title, like the note. Deleting the Story removes the title.
- **Privacy (Freya's rule, same as notes):** titles are family content. Logs, error reports, analytics, and Mux metadata carry IDs only, never the title (see the note rule above, the [A-06 memo](../decisions/A-06-recording-upload-recovery.md) “Logs: IDs only… never Story titles”, and the [A-08 memo](../decisions/A-08-region-residency-storage.md) “IDs only (no titles or names)”). Titles are stripped from local recovery backups (Freya, 2026-10-16), so a draft or Story restored from a backup has no title and shows the default.

Actions:

- **Watch**
- **Record Again**
- **Add to Bitsy's Bookshelf** (one pick) or **Add to [N] Bookshelves** (several)

**As built for MVP (DRIFT-08 (Jake, 2026-10-31, as relayed by Cid; merged in #79)):** there is no separate **Watch** button; the inline preview has its own play controls. The actions are **Add to Bitsy’s Bookshelf** (or **Add to [N] Bookshelves**), **Record Again**, and **Discard**.

Choosing Record Again asks:

> **Record again?**  
> Your last take is kept until you save a new one.

Actions: **Cancel** and **Record Again**. Confirming returns to recording without discarding anything: the last take is kept until a new take is saved (A-06 safety). While the new take is being set up, the screen repeats “Your last take is kept until you save a new one.” with **Keep last take**, which returns to the last take. Re-recording should not create a clutter of drafts. Current app copy: `apps/app/src/components/confirm.ts:50-52` and `apps/app/src/app/record.tsx:366-367`. **Decided (Cid, 2026-10-28, under Jake's delegation "You make those calls" at 10:02 AM ET as relayed by Cid; pending Jake's merge of PR #78).**

### 9.15 Uploading, retry, and success

**Purpose:** Make progress reassuring and understandable.

**MVP status (DRIFT-08) (Jake, 2026-10-31, as relayed by Cid; merged in #79):** the progress, failure, and success screens below are **deferred from MVP, not built**. They stay here as the target design. As built for MVP:

- **While adding:** the review screen stays in place with its controls disabled. There is no progress percentage and there are no rotating status lines.
- **If adding fails:** the review screen stays, with the recording, title, note, and Bookshelf picks kept, and shows “Your Story is still here. Please try again.” The Reader taps the same **Add to …** action again; nothing sends them back to the camera.
- **On success:** a success haptic, then the app opens the new Story in the Story Player on one of the picked Bookshelves (the draft’s primary Bookshelf when it received the Story). There is no success screen and no **Done** action.
- **Try saving again** is a different state: it appears on the recording screen only when a new take could not be saved on the phone, with **Discard**.

Show actual upload progress alongside rotating Reader-perspective status lines such as:

- **Dusting off the cover…**
- **Turning the pages…**
- **Gathering the storybooks…**
- **Finding a cozy spot…**
- **Gather your stuffies, it's story time!**
- **Making a little magic…**
- **Almost to the Bookshelf…**

Example: **Dusting off the cover…** / *Adding your Story — 68%*.

If the upload fails:

> **Your Story is safe. ❤️**  
> We couldn't finish adding it to Bitsy's Bookshelf. We'll need to try again.

With several picks: *We couldn't finish adding it to your Bookshelves. We'll need to try again.* (**Assumption (logged)**). A retry links all picks together or none.

Primary action: **Try Again**.

Retry must resume or retry the existing submission; it must never send the Reader back to the camera or require re-recording. The product should preserve recordings through upload failures and, where possible, interruption/backgrounding.

On success:

> **Your Story is on Bitsy's Bookshelf! ❤️**  
> Bitsy can watch it whenever she wants.

With several picks: **Your Story is on [N] Bookshelves! ❤️** / *Bitsy and Jack can watch it whenever they want.* (list up to three child names, then “and [N] more”; **Assumption (logged)**).

Primary action: **Done**. A secondary **Watch Story** action may be present, but Done remains primary.

### 9.16 Story Player

**Purpose:** Create a simple, immersive story viewing experience.

A Story opens from its card to a player with a prominent Play action. Do not require sound to start automatically. Controls are minimal:

- Play/pause
- Seek/scrub
- Volume
- Full-screen / exit full-screen

When not full-screen, show Reader profile image, Reader name, Story title, and date. Example:

> **The Tale of Peter Rabbit**  
> **Read by Grandma**  
> September 18, 2026

At the end of a Story with another Story available on the current Bookshelf:

> **Up Next**  
> *The Velveteen Rabbit*  
> Read by Aunt Sarah

Actions: **Play Next Story**, **Back to Bookshelf**.

At the end of the final Story:

> **The End ❤️**

Actions: **Watch Again**, **Back to Bookshelf**.

If playback fails:

> **We couldn't play this Story right now.**  
> Check your connection and try again.

Action: **Try Again**.

## 10. Permissions and Business Rules

### 10.1 Contextual roles

One account can be both Parent and Reader. There is no permanent role selection.

- A Parent owns and manages their own child’s Bookshelf.
- The same person can record a Story for their own child.
- That person can also be a Reader on someone else's Bookshelf.
- Permissions are determined by the current Bookshelf relationship.

### 10.2 Permission matrix

| Action | Parent for current Bookshelf | Reader for current Bookshelf |
|---|---:|---:|
| View Bookshelf | Yes | Yes, own Stories only |
| Watch Stories | All Stories | Own Stories only |
| Record/add a Story | Yes | Yes |
| View Readers | Yes | No |
| Invite Readers | Yes | No |
| Remove Reader access | Yes | No |
| Remove a Story from this Bookshelf | Yes (own Bookshelf only) | No |
| Delete a Story everywhere | No (Jake, 2026-10-16) | Own Stories only |
| Add an existing Story to another Bookshelf | Yes | No |
| Create child/Bookshelf | Yes | No |

### 10.3 Reader access

- A Reader relationship is between a person and a Bookshelf, not between a person and a family.
- Readers can belong to multiple Bookshelves, including Bookshelves belonging to different families.
- Inviting a Reader to Bitsy's Bookshelf does not grant access to any other Bookshelf unless selected in that invitation or invited later.
- Creating a new Bookshelf for Jack does not automatically add existing Readers.
- Readers see only their own Stories within a Bookshelf. They must not see other Readers' Stories or browse the Parent's full collection.
- Removing a Reader removes their ability to access or add Stories on that Bookshelf. Their submitted Stories remain available to the Parent and child.
- **Decided (Jake, 2026-10-15, relayed by Zidane):** A removed Reader cannot access their own past Stories while removed. Re-inviting them restores their relationship and access to their own submitted Stories on that Bookshelf, without requiring another account.

### 10.4 Invitations

- An invitee without an account: invitation → accept → account creation → ready to record.
- An invitee with an account: invitation → sign in → accepted Bookshelf(s) appear in Your Library.
- Multiple Bookshelves in one invitation may be accepted in one flow.
- If the Parent enters the email address of their own account, show: **You can’t invite yourself. Enter the email of the person you’d like to invite.**
- If a Reader is already active on a selected Bookshelf, do not create a second relationship; show: **This email already has Reader access to one of the selected Bookshelves.** As with the pending-invitation text (DRIFT-03), this one message covers invitations to one or several Bookshelves (DB-06/INV-03) (Cid, 2026-11-01; merged in #79).
- If an invitation is pending, show: **An invitation is already waiting for this email. Resend it, or cancel it to send a corrected one.** This text is the same for one or several Bookshelves and does not suggest waiting for the invitation to expire. **Decided (Cid, 2026-10-28, under Jake's delegation "You make those calls" at 10:02 AM ET as relayed by Cid; pending Jake's merge of PR #78).**
- Parents can cancel a pending invitation and send a corrected one if contact information was entered incorrectly.
- Expired invitations state that they are no longer active and direct the Reader to request a new invitation.
- Declining an invitation creates no access; a Parent may invite the person again.
- Do not attempt to infer that different email addresses belong to the same person. Separate accounts remain separate unless the person uses the same account.
- **Decided (Jake, 2026-10-15, relayed by Zidane):** An invitation expires seven days after issue. Token handling below remains **Assumption (logged)** (implemented in PRs #71 and #75). Resending issues a new token and invalidates the old one; cancelling invalidates the pending token. Acceptance requires signing in with the invited email address (case-insensitive match); if another account is signed in, no Bookshelf access is granted until the invitee authenticates with the invited address.
- **Invitation link privacy (current behavior, PRs #71 and #75; [supabase/README.md](../../supabase/README.md), [edge-functions.md](../architecture/edge-functions.md)).** An invitation link carries a secret token after `#token=` in the address; browsers do not send that fragment in requests, so it does not reach server access logs. On web, the app captures it and removes it from the address bar and browser history before any screen reads the address, and never writes it back. A `?token=` form of the link is different: it still reaches the server, and can land in its access logs, before the app strips it from the address; fixing that is the deferred item from PR #75. Only the `#token=` fragment form stays out of requests. The server uses only a hash of the token for checks, and the app's functions must not log request bodies or invitation URLs.
- **Pending invitation while signing in (current behavior, PR #75; [supabase/README.md](../../supabase/README.md), [progress](../plan/progress.md)).** If the invitee must sign in first, the app keeps the pending invitation on that device for at most one hour; it survives opening the start page in another tab and Back/Forward navigation. Expired entries are rejected. The stored entry is cleared when the invitation is accepted, declined, or found unavailable, or when the signed-in email does not match. After a wrong-email result the app still holds the invitation in memory; if the invitee then requests a new sign-in link, it is stored again with a new one-hour expiry.
- **Sign-out (current behavior; [supabase/README.md](../../supabase/README.md), [production readiness](../operations/production-readiness.md)).** Signing out with the app's **Sign out** button clears any pending invitation on that device and clears the remote view, so no Bookshelves or Stories from the signed-out account remain on screen. For a sign-out that starts outside that button, the app also clears the pending invitation when it receives Supabase's `SIGNED_OUT` event (a best-effort cleanup, as with the button). **Local mode:** A local production build has no sign-in or sign-out (it always shows the signed-out state, e.g. “Sign in to see Your Library.”), because local mode is a local check only and real use will go through Supabase builds once the hosted gates open (see current state); the dev-only test panel provides sign-in and sign-out in development builds (Cid, 2026-10-31, as Family Story lead; pending Jake's merge of Vivi's PR).

### 10.5 Bookshelf and Story sharing

- Each Bookshelf belongs to one child and one Parent account.
- A Story is one recording. It may appear on one or multiple Bookshelves.
- Sharing a Story across Bookshelves must not duplicate the underlying Story/video.
- When a Parent shares an existing Story, they select target Bookshelves. A Story already on a target Bookshelf must be shown as **Already on Jack's Bookshelf** and cannot be added again.
- Removing a Story from Jack's Bookshelf removes Jack's access only; it remains on Bitsy's Bookshelf and every other Bookshelf where it is shared.
- Siblings may watch a shared Story together. The player should not imply the Story belongs exclusively to a single child.

### 10.6 Removal and deletion

There are two distinct actions (Jake, 2026-10-16, relayed by Zidane):

1. **Remove from this Bookshelf (Parent):** unlinks the Story from the current child's Bookshelf only (one story_bookshelves row). It never affects other Bookshelves or other families. Jake prefers an undo here if cheap to build: after removal, show **Undo**, which restores the link (**Assumption (logged)**; superseded for MVP by the as-built note below). Confirm copy (**Assumption (logged)**; superseded for MVP by the as-built note below): **Remove this Story from Bitsy's Bookshelf?** / *It stays on any other Bookshelf it's on.* / **Cancel**, **Remove**.

   **As built for MVP (DRIFT-12) (Jake, 2026-10-31, as relayed by Cid; merged in #79):** the Parent sees **Remove from this Bookshelf** on the Story page only in hosted (cloud) mode. The confirm reads “Remove “[Story title]” from this Bookshelf?” / “Only you, the Parent, can restore this Story to this Bookshelf within 30 days.” with **Cancel** and **Remove**. It does not include the “It stays on any other Bookshelf it’s on.” line. After removal, the same page shows **Removed from this Bookshelf**, the same 30-day line, **Restore to Bookshelf**, and **Back to Bookshelf**. There is no **Undo** toast. If restore fails: “This Story is no longer available to restore.” The server keeps the link restorable by that Parent for 30 days.
2. **Delete Story (creator only):** a soft delete. The named confirm reads **Delete “{title}”?**. After confirmation, the Story is hidden everywhere and appears in **Recently Deleted** in Your Library, with its trimmed title, days remaining, and **Restore** (built in PR #79, per Freya’s design). Hosted and local Stories can be restored during the 30-day window; local deletion keeps the Story and media until its window expires, then app startup purges them. At the hosted cutoff, the server sweep begins purging database rows; every Storage object under the Story prefix, including orphaned unpublished segments and objects not listed in media_paths; and Mux assets found by passthrough (the Story ID), including assets never recorded in the database.

When a Story's last Bookshelf link is removed, it enters the same hosted 30-day purge. **Recently Deleted in PR #79 lists whole-Story creator deletions (`story_deleted`) only; it does not list last-link removals.** The Parent who removed the last link can restore it inline on the Story page with **Restore to Bookshelf** during the window; the Library list does not offer a Reader restore for that row (last-link removals are restored only by the removing Parent inline; this supersedes the 2026-10-16 owning-Reader restore) (Jake, 2026-11-01, relayed by Cid). After day 30 the Story is erased for good (Jake, 2026-10-16, relayed by Zidane). Recently Deleted rows show the Story title, days remaining, and **Restore**. A child-erasure (counsel-pending exception) is not listed (**Assumption (logged)**).

**Formal erasure requests by a Parent (Jake, 2026-10-16, relayed by Zidane):** remove the Story only from that Parent's own Bookshelf. Exception, **pending counsel confirmation**: a request about the Parent's own child appearing in the Story erases it everywhere (hidden on every Bookshelf right away, purge begins at day 30, not restorable by the Reader). Removed Readers and other families can do neither.

Delete Story (the Reader's soft delete, purged after 30 days) has broader consequences and must be hard to reach, clearly named, and require explicit confirmation. It should not be the prominent player action.

Deleting a Bookshelf removes it and its Story access from that Parent's Library. Stories shared with other Bookshelves remain there; a Story left with no Bookshelf links enters the 30-day purge (Jake, 2026-10-16). Confirmation copy:

> **Delete Bitsy's Bookshelf?**  
> This will remove the Bookshelf and its Stories from your Library.  
> Stories shared with other Bookshelves will remain there.

Destructive action: **Delete Bookshelf**.

### 10.7 Story lifecycle

- A submitted Story is a finished keepsake, not an editable post.
- A Story is either a **Book Reading** associated with one eligible public-domain Book or a **Personal Story** associated with an optional title and prompt.
- The MVP must not offer, promote, or provide search results for copyrighted books. Any manually entered Book Reading must be limited to a book that is public domain in the product's supported territory.
- After submission, the Reader can watch their own Story, see Bookshelves it was sent to, and record another Story.
- A Reader cannot edit a submitted Story (except its Story title and its listener note, which the owning Reader may edit at any time while an active Reader; Jake, 2026-10-15 and 2026-10-17; Parents can edit neither on a Story someone else recorded, while a Parent who recorded a Story is its owning Reader for these edits, DRIFT-21), change its Book or Personal Story details or recipient, remove it from a Bookshelf, or replace it. The owning Reader can delete their own Story (soft delete with 30-day undo, then full purge; Jake, 2026-10-16, relayed by Zidane); a removed Reader cannot.
- If a Reader made a mistake, they can delete it and record a new Story. The Parent can remove the incorrect Story from their Bookshelf.
- Multiple recordings of the same book are allowed and meaningful; the same book does not mean a duplicate Story.
- Accidental duplicate submission caused by retries/network behavior must result in only one Story and one user-facing success outcome.
- Ordinary Reader account deletion keeps previously submitted Stories on Bookshelves and attributed to the Reader name where available. A formal erasure request, including opting into “Also delete my Stories,” deletes that Reader's Stories under A-05.
- Changing a Parent or Reader email/phone must not affect their Bookshelves, Stories, or relationships.

## 11. Product-Level Data Objects

This section describes information the product needs to represent; it does not prescribe storage or technical design.

| Object | Product-level information and relationships |
|---|---|
| **Person / Account** | Name, contact identity, profile image, and the Bookshelf relationships where the person is a Parent or Reader. |
| **Child** | Name, optional photo/avatar, and one Bookshelf. The child has no account in MVP. |
| **Bookshelf** | Child, owning Parent, its active/pending Reader relationships, and the Stories available on it. |
| **Reader relationship** | Connects a Person to a Bookshelf; records status such as pending, active, removed, declined, or expired as needed for the product experience. |
| **Invitation** | Invited name/contact, selected Bookshelves, status, and the ability to cancel/resend where appropriate. |
| **Book** | Title, optional author, public-domain eligibility for the supported territory, book cover when available, and source reference when selected. Manually entered Books require a public-domain confirmation. |
| **Story** | One recording, Story type (Book Reading or Personal Story), optional associated Book, optional Personal Story title/prompt, optional short note to the listener (PR #39), optional Reader-given Story title (max 60 characters; Jake, 2026-10-15), Reader, creation date, upload/submission state, and Bookshelves where it is available. |
| **Story–Bookshelf availability** | The relationship that determines which Bookshelves can access a Story. This enables sharing without duplication. |
| **Notification** | Recipient, trigger, content, delivery/read state, and destination such as a newly added Story. **Deferred from MVP, not built** (§12; DRIFT-13). |

## 12. Notifications

### MVP notification requirements

**MVP status (DRIFT-13) (Jake, 2026-10-31, as relayed by Cid; merged in #79):** Parent notifications are **deferred from MVP, not built**. The app has no notification center and creates no notification events. The decided requirements below (including in-app-only delivery, Jake, 2026-10-15) stay as the target for when notifications are built. The Reader’s in-app confirmation for MVP is the Story opening in the Story Player (§9.15).

- Notify the owning Parent when a Reader successfully adds a Story to their child's Bookshelf. With several picks (P-09), send one notification per distinct owning Parent per submission, naming each of their children's Bookshelves, deduplicated on (submission ID, Parent) (**Assumption (logged)**). **Decided (Jake, 2026-10-15, relayed by Zidane):** MVP delivery is through an in-app notification center only; do not send push or email notifications.
- The notification should name the Reader, child, and Book or Personal Story title when known. Example:

> **Grandma just added a new Story to Bitsy's Bookshelf!**  
> *The Tale of Peter Rabbit*

- The Parent can mark the notification as read; tapping it opens the relevant Story.
- A confirmation to the Reader after submission is required in-app; notification to the Reader is not required for MVP.

## 13. Errors, Empty States, and Edge Cases

### Recording and upload

- If recording is interrupted after it has been saved as a durable draft, preserve it and communicate: **Your Story is still here.** Before that point, preservation is best effort and the app makes no force-quit recovery promise. On returning after a recoverable interruption, direct the Reader to the saved draft.
- If a Reader loses connectivity while uploading, keep the recording safe and offer **Try Again**. Do not imply it is lost. As built for MVP, the review screen stays with “Your Story is still here. Please try again.” and the same **Add to …** action retries (§9.15; DRIFT-08).
- Internet access is required for MVP uploads and playback. Offline downloads are future scope.
- If a public-domain book search finds no match, eligible manual entry must always be available.
- A manually entered Book may not have a cover. The product needs a graceful fallback visual treatment rather than a broken or blank Story card.
- A Personal Story must have a graceful fallback visual treatment and may not require a title or prompt.

### Bookshelf and account states

- A new Parent should see the approved empty Bookshelf state, not a generic “No items” message.
- A Reader who has no Stories on a Bookshelf sees a welcoming record-first state and no other Readers' Stories.
- If a Parent adds a child, offer reuse of existing Stories, invite someone to read to the new child, or defer.
- If the same Story is already available on a Bookshelf, do not create a duplicate access entry.
- If an individual cannot play one Story, they should still be able to use the rest of the Bookshelf.
- If someone opens an expired or declined invitation, clearly explain the state and route them to request a new invitation rather than leaving a dead end.

## 14. Success Metrics

The MVP should be judged by whether it creates an ongoing family ritual, not only by downloads.

### Activation and completion

- Parent account to first Bookshelf created.
- Parent invitation sent to Reader acceptance.
- New Reader to first completed Story.
- Recording started to Story successfully added.
- Upload retry success rate.
- Parent notification to Story playback (once notifications are built; deferred from MVP, §12).

### Retention and engagement

- Percentage of Readers who add a second Story.
- Stories per active Bookshelf per month.
- Percentage of active Bookshelves with more than one Reader.
- Repeat Story playback and repeat family sessions, where measurable.

### Quality and trust

- Recording/upload failure rate.
- Percentage of interrupted uploads ultimately completed without re-recording.
- User-reported ease of recording, especially among less technical Readers.
- Parent feedback that the Stories help their child feel connected to loved ones.

## 15. Future Features

Potential future directions, intentionally excluded from MVP:

- Offline Story downloads for travel or no-connectivity viewing.
- Favorites, playlists, recently watched, and filtering by Reader or Book.
- Child-friendly viewing mode or child accounts, if appropriate.
- Reactions, thank-yous, and family messaging.
- Book barcode scanning, copyrighted-book support, and richer book discovery/recommendations.
- More sophisticated book-cover fallback and book metadata handling.
- Story collections, milestones, physical keepsakes, or printable library artifacts.
- Captions, accessibility enhancements, and language features beyond baseline platform accessibility.
- Optional editing tools after carefully considering the “finished keepsake” principle.

## 16. Product Decisions: Open and Partly Decided

These decisions are not blockers to the product model but should be resolved before final UX and build planning.

1. **Account access options:** Decided 2026-10-14 (A-03): email magic-link sign-in first; Apple and Google sign-in later.
2. **Invitation channel behavior:** Decided (Jake, 2026-10-15): email invitations with a seven-day expiry; see §10.4.
3. **Public-domain book source behavior:** Decided 2026-10-15 (P-02): Open Library, US only, with manual entry as the fallback; search and manual entry share the same US public-domain eligibility rule. Open Library search is **deferred from MVP**; MVP searches a curated in-app public-domain collection (DRIFT-13) (Jake, 2026-10-31, as relayed by Cid; merged in #79).
4. **Manual-book visual fallback:** Assumption (logged): original watercolor tile with a large initial and “Book” badge; Personal Stories use a heart and “Personal Story” badge.
5. **Parent notification detail:** The Reader receives an in-app submission confirmation; a separate Reader notification is not required for MVP. Parent delivery is in-app only (decided by Jake, 2026-10-15), as described in §12. Parent notifications are **deferred from MVP, not built** (DRIFT-13) (Jake, 2026-10-31, as relayed by Cid; merged in #79).
6. **Story deletion confirmation:** Decided 2026-10-15 (P-05): confirm screen that names the Story, then 30-day restore through Recently Deleted. The Library list is built in PR #79, per Freya’s design; it shows creator-deleted Stories with their title, days remaining, and **Restore**. Decided 2026-10-16 (Jake): a Story creator can delete a Story (soft delete, 30-day restore, full purge); a Parent removes another creator’s Story from their own Bookshelf; a Story with no links left enters the same hosted 30-day purge, restorable only by the removing Parent inline through **Restore to Bookshelf** (last-link removals are restored only by the removing Parent inline; this supersedes the 2026-10-16 owning-Reader restore) (Jake, 2026-11-01, relayed by Cid); a Parent's formal erasure is limited to their own Bookshelf except for their own child (pending counsel) (§10.6).
7. **Maximum recording length and size expectations:** A 30-minute, 720p ceiling and 10 Mbps requested capture bitrate are **deferred (Jake, 2026-10-15)** until measured on a physical phone (Roadmap 8); keep them as working values until then; use a clear Reader-facing explanation.
8. **Privacy and retention policy:** A-05 default approved 2026-10-14; A-08 US-only invite beta with A-05 retention approved 2026-10-15 (Jake), gated on Freya and counsel sign-off before real family media.
9. **Accessibility and supported-device requirements:** Decided 2026-10-14 / 2026-10-15 (A-07): phones only (no iPad); iOS 17+, Android 10+, current Chrome/Safari/Firefox; system text scaling and screen-reader labels; no captions in v1.

## 17. Concise End-to-End Happy Path

Ali creates **Bitsy's Bookshelf** and sees that it is waiting for its first Story. Ali invites Grandma to read to Bitsy. Grandma accepts the invitation, creates an account if needed, and sees Bitsy's Bookshelf in **Your Library**. Grandma taps **Record a Story**, chooses **Tell a Story**, selects the optional prompt **A story about when you were little**, receives a few gentle first-time tips, and starts recording with the front camera after a three-second countdown. She pauses once, finishes, watches the preview, sees Bitsy's Bookshelf already picked under **Which Bookshelves should this Story go to?**, and taps **Add to Bitsy's Bookshelf**. When the Story is added, the app opens it in the Story Player on Bitsy’s Bookshelf (the progress and success screens and the Parent notification are deferred from MVP; DRIFT-08, DRIFT-13). Later, Ali opens Bitsy's Bookshelf with Bitsy, taps Grandma's story card, and they watch together.

---

## Appendix: Requirements Summary

The MVP is successful when a Parent can set up Bitsy's Bookshelf, a loved one can record and safely add a Story with minimal help, and the Parent and child can return to a beautiful, personal collection of Stories again and again.

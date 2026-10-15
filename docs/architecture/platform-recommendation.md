# Platform and architecture recommendation

**Reviewed:** 2026-09-24  
**Status:** Historical recommendation. A-01 selected React Native + Expo + TypeScript as the client direction; Jake selected Supabase + Mux for the next integration milestone on 2026-10-15. Production use remains gated by A-08. See the [current plan](../plan/README.md), [current state](../plan/current-state.md), and [architecture](../plan/architecture.md).

## Recommendation

Use **React Native with Expo and TypeScript** for the iOS and Android apps, and ship a deliberately small, authenticated **web watch experience** in the first release (A-02, decided 2026-10-14: watching only, no recording). The mobile apps own recording and the full Parent/Reader workflows. The web experience focuses on finding and playing Stories; it does not need to reproduce the recording flow.

Share product rules, API contracts, data types, and selected UI where that genuinely helps. Do not require the native apps and website to have identical screens. Expo supports web output through React Native for Web, and Expo Router can share route structure across iOS, Android, and web. Expo also permits web-specific React DOM components, so a web playback page can use browser semantics and controls where they are a better fit. ([Expo web](https://docs.expo.dev/workflow/web/), [Expo Router](https://docs.expo.dev/router/introduction/))

At the time of this 2026-09-24 review, it was too early to lock the cloud vendor, database schema, detailed API, or media pipeline. The repository then contained a simulated browser prototype. Since then, the Expo app has gained Bookshelf, recording, and Story Player routes, local repositories, camera capture, and sample playback. This paragraph and the phased recommendations below are historical rationale; use the current plan links above for implementation status.

## Why Expo and React Native fit this product

- **Mobile is the primary experience.** React Native lets the team build iOS and Android interfaces in TypeScript while retaining access to platform-specific code for the camera, local files, and OS behavior when required.
- **The web requirement is narrow.** Expo can deliver web routes from the same project, but the web UI can use browser-oriented components. Start with sign-in, a person's accessible Bookshelves, and Story playback. Add management or recording to web only if product evidence later calls for it.
- **The existing prototype is JavaScript-based.** That makes TypeScript and React a relatively natural continuation for the current project, although the prototype does not prove the production platform choice by itself.
- **The ecosystem has relevant media APIs.** Expo Camera supports video capture across native and web targets; Expo Video supports playback on iOS, Android, and web. For this product, recording should be enabled only in mobile apps and the web should be treated as playback-first. ([Expo Camera](https://docs.expo.dev/versions/latest/sdk/camera/), [Expo Video](https://docs.expo.dev/versions/latest/sdk/video/))
- **One repository need not mean one presentation.** Use shared domain models and service contracts, then keep the recording interface native-feeling and make web playback responsive, accessible, and easy to use with a keyboard or assistive technology.

For production development, use Expo development builds so the project can include and configure native modules; treat Expo Go as a quick preview tool rather than the production baseline. ([Expo development builds](https://docs.expo.dev/develop/development-builds/introduction/))

## The main technical risk: keeping a recording safe

Framework choice does not solve the product's strongest reliability requirement. The PRD promises that a Reader's recording survives interruptions and failed uploads. Expo Camera's recording API writes to a cache URI, so the app needs to move a completed recording into app-managed durable storage before it considers that draft protected. Expo FileSystem supports uploads and background-session options, but its documentation describes limits around restoring upload-task state after app termination. Expo BackgroundTask is deferred work scheduled by the operating system, not a promise of an immediate or uninterrupted upload. ([Expo Camera](https://docs.expo.dev/versions/latest/sdk/camera/), [Expo FileSystem](https://docs.expo.dev/versions/latest/sdk/filesystem/), [Expo BackgroundTask](https://docs.expo.dev/versions/latest/sdk/background-task/))

Before building the full recorder, run a short proof of concept on real iOS and Android devices. Record a clip, persist it locally, background and relaunch the app, interrupt connectivity during upload, retry, and verify that the server creates exactly one Story. Then verify private, authorized playback in the target web browsers. Test what the app can recover after ordinary interruption and after force-quit separately; do not promise recovery the operating systems do not provide. If the Expo path fails the product's recovery bar, assess a native transfer module or media SDK before investing in the full feature. Flutter and web-wrapper alternatives would need the same proof.

## Platform options considered

| Option | Strength for this product | Cost or concern | Assessment |
|---|---|---|---|
| **React Native + Expo** | Shared TypeScript app for iOS and Android; can also serve a compact web surface; relevant camera, file, and playback APIs | Native media recovery and browser playback still need device/browser testing; native extensions may be needed | **Recommended**, given mobile priority, the user's current preference, and the JavaScript prototype |
| **Flutter** | Strong shared mobile UI and a supported web target; camera and video-player packages exist | Flutter describes web as most suitable for app-centric experiences; its web accessibility layer needs deliberate validation, and a reading/listening site benefits from browser-native semantics. It adds Dart to a JavaScript prototype. ([Flutter web](https://docs.flutter.dev/platform-integration/web), [Flutter web accessibility](https://docs.flutter.dev/ui/accessibility/web-accessibility), [Flutter camera](https://pub.dev/packages/camera), [Flutter video playback](https://docs.flutter.dev/cookbook/plugins/play-video)) | **Credible second choice.** Prefer it if the people maintaining the app are more effective in Dart or want a tightly unified custom UI across platforms |
| **Kotlin Multiplatform** | Share business logic while keeping native iOS and Android interfaces, or share UI with Compose Multiplatform | Requires Kotlin and potentially Swift-facing integration. Android/iOS support is stable, while Compose Multiplatform for web and Kotlin/Wasm are currently documented as beta; the web reader should be evaluated against that status. ([KMP platform stability](https://kotlinlang.org/docs/multiplatform/supported-platforms.html), [KMP overview](https://kotlinlang.org/docs/multiplatform/kmp-overview.html)) | **Strong if native UI fidelity or Kotlin expertise becomes the priority; not the simplest fit today** |
| **Native SwiftUI + Kotlin/Jetpack Compose, with separate web** | Most direct access to each mobile platform's conventions and APIs | Separate mobile implementations and a web client cost more to build and keep aligned | **Best when platform-specific polish and control outweigh the one-codebase goal** |
| **Web app + Capacitor** | Web-first product can also be packaged for iOS and Android; Capacitor exposes native plugins and escape hatches | Camera-video recording and durable transfer would likely need native plugin work; the central mobile recording journey would live in a web view | **Not preferred** while recording is core and mobile is the priority. ([Capacitor](https://capacitorjs.com/docs)) |

No framework eliminates platform-specific testing. The meaningful comparison is how much application UI and logic can be shared without compromising recording reliability, web accessibility, or each platform's behavior.

## A suitable initial architecture boundary

Keep the client replaceable from the backend, and make server authorization the authority for every bookshelf and Story. A reasonable first shape is:

1. **Mobile client:** React Native/Expo app with recording, review, and upload. Keep recording state, durable local draft state, and network transfer state explicit.
2. **Web client:** authenticated, responsive watch/listen routes. The web surface asks the server for only Bookshelves and Stories the signed-in person may access. It does not expose another Reader's Stories.
3. **Backend/API:** owns accounts, contextual Parent/Reader membership, invitations, Bookshelves, Story metadata, upload sessions, and notifications. Enforce access rules on the server, not only by hiding client screens.
4. **Media storage:** private object storage for originals and playback renditions. The browser gets playback access only after authorization; avoid public, permanent media URLs. Choose the storage provider and any CDN/transcoding service after testing expected clip size, upload recovery, playback formats, geography, privacy needs, and cost.
5. **Story availability:** represent a Story once and connect it to each Bookshelf that can access it. This follows the PRD's sharing behavior and avoids duplicate media when a Parent reuses a Story.
6. **Submission safety:** keep the local recording until the server confirms successful finalization. Use resumable/chunked transfer if the selected storage supports it, plus an idempotency key so a retry cannot create a duplicate Story or success notification.

These are architecture boundaries, not a vendor or schema decision. The PRD already describes contextual memberships and Story-to-Bookshelf availability; those rules should remain intact regardless of client framework.

## Suggested implementation sequence

### Repository setup

Keep the current browser prototype in place as the UX reference. It already has its own local server and check script, but no app package or production backend. Add the new Expo project at `apps/app/` so native and future web code do not overwrite `dist/` or the prototype's root scripts. Expo's current default template includes TypeScript and Expo Router and is the documented starting point for a multi-screen app. ([Create an Expo project](https://docs.expo.dev/get-started/create-a-project/), [project templates](https://docs.expo.dev/more/create-expo/))

Keep the first dependency lockfile with that app. Do not add monorepo tooling or shared packages until a second real app/service needs to share code. Use the Expo SDK version and compatible library versions generated by the project tool, commit the lockfile, and run the app on Android, iOS, and web early. Start with a development build when camera/native integration begins; Expo Go is useful for a quick first render but does not include arbitrary native modules or app-specific configuration. ([Expo development builds FAQ](https://docs.expo.dev/develop/development-builds/faq/))

An initial structure can stay small:

```text
.
├── apps/
│   └── app/             # Expo Router app for iOS, Android, and web playback
├── assets/              # Shared brand assets
├── docs/                # PRD, architecture report, and decision register
├── dist/                # Existing browser prototype/hosting output
├── scripts/             # Existing prototype checks
└── server.cjs           # Existing prototype preview server
```

Within the Expo app, keep routes, Story/Bookshelf types, fixture data, and a few service boundaries clear. A `StoryRepository` can supply bookshelf and Story data; a `DraftStore` can retain an unfinished local recording; `MediaCapture` and `MediaUploader` can isolate device capture and transfer. Start these with fixture/local implementations where backend choices are still open. Keep screens from calling a chosen cloud SDK directly. Avoid building a general plugin architecture before a second implementation actually needs it.

### First milestone: a Bookshelf and one Story

Make the first user-facing milestone the **Bookshelf → Story Player** journey. Show a sample Bookshelf and Story cards, open a Story, play it, and move to the next one. Run that surface on iOS, Android, and web, with the web experience limited to browsing and watching. Use fixture metadata and a licensed/sample video while auth and storage decisions remain open. This tests the shared navigation/data boundary, mobile and browser playback, responsive layout, and accessibility without tying the product to a backend prematurely.

At the same time, make a small native-media spike its technical gate: record a short clip on actual iOS and Android devices, copy it out of the camera cache into app-managed durable storage, reopen the app, and verify that the draft can still be reviewed. Expo documents that camera video is first saved to cache, so the copy-and-recovery behavior should be proven rather than assumed. ([Expo Camera](https://docs.expo.dev/versions/latest/sdk/camera/))

Once that passes and account, privacy, and backend choices are settled, the next milestone should be the true vertical slice: Reader signs in, records and uploads a Story with retry-safe finalization, then a Parent with access watches it from the Bookshelf on mobile and web. Keep the local recording until the server confirms finalization. That slice proves the product's critical path end to end.

## Decisions agreed so far

- **Working client choice:** React Native + Expo + TypeScript, agreed as the provisional direction. The camera/upload recovery proof remains a technical gate before committing to the production recorder.
- **Platform intent:** iOS and Android are primary. Web playback ships in the first release as a lightweight watching/listening surface and does not record Stories (A-02, decided 2026-10-14). Its exact signed-in actions and web auth remain open (A-03, #10).

Next, settle the account/authentication and backend boundary, deletion/retention policy, and upload recovery contract before persisting real family media. Invitation delivery, book catalog, and notification details can wait until their features are scheduled.

## What would change this recommendation

Choose Flutter if Dart expertise is materially stronger or the team values a highly consistent custom UI over browser-native web treatment. Choose Kotlin Multiplatform or full native clients if native-specific recording behavior and platform fidelity outweigh a shared client. Choose a web-first Capacitor approach if the product later shifts toward browser use and mobile capture becomes a secondary feature. If the web watch experience grows into a substantial, content-rich site, split it into a dedicated React web app while retaining the same backend contracts.

## Official documentation reviewed

- [Expo web](https://docs.expo.dev/workflow/web/), [Expo Router](https://docs.expo.dev/router/introduction/), [Expo development builds](https://docs.expo.dev/develop/development-builds/introduction/)
- [Expo Camera](https://docs.expo.dev/versions/latest/sdk/camera/), [Expo Video](https://docs.expo.dev/versions/latest/sdk/video/), [Expo FileSystem](https://docs.expo.dev/versions/latest/sdk/filesystem/), [Expo BackgroundTask](https://docs.expo.dev/versions/latest/sdk/background-task/)
- [Flutter web](https://docs.flutter.dev/platform-integration/web), [Flutter web accessibility](https://docs.flutter.dev/ui/accessibility/web-accessibility), [camera package](https://pub.dev/packages/camera), [Flutter video playback](https://docs.flutter.dev/cookbook/plugins/play-video)
- [Kotlin Multiplatform overview](https://kotlinlang.org/docs/multiplatform/kmp-overview.html), [platform stability](https://kotlinlang.org/docs/multiplatform/supported-platforms.html)
- [Capacitor documentation](https://capacitorjs.com/docs), [Apple SwiftUI](https://developer.apple.com/swiftui/)

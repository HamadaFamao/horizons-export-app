# Family Studio mobile screen-sharing compatibility

Reviewed 13 September 2026 against the Screen Capture specification, current MDN browser-compatibility data, Chromium WebView sources, Android platform documentation, and LiveKit documentation.

## Decision

Family Studio should use browser capability detection and offer publishing only when `navigator.mediaDevices.getDisplayMedia` exists. Mobile browsers and mobile-installed PWAs must not receive a simulated or experimental sharing flow. They can join the meeting, use voice/video, and watch a screen published by a supported desktop participant.

The production implementation already follows this decision. Unsupported clients see:

> This browser cannot share its screen. Join from a supported desktop browser to present. You can still watch here.

The publish/request action is disabled when capture is unavailable, and an unsupported invite cannot be accepted. No workaround or new production change is required by this investigation.

## Compatibility matrix

| Platform | Publish screen from Family Studio web app | Classification | Details |
| --- | --- | --- | --- |
| Android Chrome | No | Unsupported | Current compatibility data marks `getDisplayMedia` unsupported. Chrome 72–88 exposed the method, but calls always failed with `NotAllowedError`; treating method presence from an obsolete build as working would be unreliable. |
| Android WebView | No | Unsupported | Chromium's WebView exposure list explicitly excludes `getDisplayMedia` because it is unsupported on Android. Native screen capture would require the containing Android application to implement Android `MediaProjection`; a web page cannot add that bridge safely. |
| Installed Android PWA | No | Unsupported | Installation does not replace the Chrome Android web engine or grant the PWA native `MediaProjection` access. Its screen-capture capability is the same as Chrome Android. |
| iPhone Safari | No | Unsupported | Current compatibility data marks Safari on iOS unsupported. All iPhone browsers use the iOS web engine, so changing the browser does not create web screen-capture support. |
| Installed iPhone PWA | No | Unsupported | Home-screen installation retains the iOS web engine and does not add ReplayKit or a Broadcast Extension. |
| Desktop Chrome | Yes | Supported | `getDisplayMedia` is supported from Chrome 72. The user must initiate every capture and choose a surface in the browser prompt. |
| Desktop Edge | Yes | Supported | Current Chromium Edge supports the standard API from Edge 79. |
| Desktop Firefox | Yes | Supported | The standard API is supported from Firefox 66. |
| Desktop Safari on macOS | Yes | Supported | Supported from Safari 13. macOS permission and a direct user action are still required. |
| Installed desktop PWA | Yes when its desktop engine supports it | Supported | A Chromium desktop PWA uses the desktop browser capability. Safari web apps on macOS inherit desktop Safari behavior. |

## Partial support

The core video screen track is supported by the desktop browsers above. Shared screen or tab **audio** varies by operating system, chosen surface, and browser. Current Famo screen publishing deliberately requests `audio: false`, while the participant's microphone remains on the meeting's normal audio track. This keeps the approved behavior consistent and avoids claiming system-audio support.

Browser-specific picker options such as system audio, current-tab preference, surface switching, and monitor filtering also vary. Family Studio does not depend on those optional controls.

Every web capture must start from a current user gesture. The browser must prompt each time; permission cannot be persisted. Cancellation or denial is a normal outcome and leaves the meeting running.

## Native mobile path

Mobile publishing is technically possible only in a native application:

- Android: LiveKit's Android SDK can publish capture obtained through Android `MediaProjectionManager`, with the required foreground service.
- iOS: LiveKit's Swift SDK can share the app with ReplayKit, or the full device through an iOS Broadcast Upload Extension.

Those are native app features, not supported approaches for the current React PWA. They require platform projects, manifests/entitlements, lifecycle handling, store releases, and physical-device testing. They should be evaluated as a separate native-mobile milestone.

## Recommended unsupported-device UX

1. Keep Join, Leave, microphone, camera, chat, files, notes, and watching another presenter's screen available.
2. Show one calm inline status: the current mobile browser cannot start screen sharing; join from a supported desktop browser to present.
3. Disable Share My Screen, Request Screen Sharing, and invitation acceptance only when the runtime lacks the API. Do not hide the reason.
4. Let the user decline an existing invitation and cancel an existing request.
5. Continue using capability detection rather than device or user-agent detection. If a mobile browser adds standards-compliant support later, Famo can expose the existing flow without a platform allowlist.
6. Keep cancellation, permission denial, capture failure, and unsupported capability as separate messages.

## Sources

- [MDN: `MediaDevices.getDisplayMedia()`](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getDisplayMedia)
- [MDN browser compatibility data for `MediaDevices`](https://raw.githubusercontent.com/mdn/browser-compat-data/main/api/MediaDevices.json)
- [Chromium: APIs not exposed in Android WebView](https://chromium.googlesource.com/chromium/src/+/HEAD/android_webview/tools/system_webview_shell/test/data/webexposed/not-webview-exposed.txt)
- [Android: Media projection](https://developer.android.com/media/grow/media-projection)
- [LiveKit: Screen sharing by platform](https://docs.livekit.io/transport/media/screenshare/)
- [WebKit: Safari 16.1 screen capture improvements are for macOS](https://webkit.org/blog/13399/webkit-features-in-safari-16-1/)

## Verification boundary

This is an API and architecture compatibility review. It does not claim new physical-device execution. Desktop publishing was already validated in Family Studio. The unsupported mobile outcomes are based on current official compatibility data and Chromium platform sources; no unreliable mobile capture attempt was added.

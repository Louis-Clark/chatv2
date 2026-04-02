# ChatV2 (Vanilla JS, minimal third-party)

A realtime chat site implemented with **plain HTML/CSS/JS** plus only platform SDKs:
- Firebase Realtime Database + Firebase Storage
- Optional Cloudinary for uploads
- YouTube IFrame Player API

## Quick start

1. Serve files from this folder (ES modules require HTTP):
   ```bash
   python3 -m http.server 4173
   ```
2. Open `http://localhost:4173`.
3. Add Firebase and Cloudinary config values in `app.js` under `config`.

## Implemented feature coverage

### Core messaging
- Realtime messaging, persistent history, username + 6-color profile
- Relative timestamps
- Edit with history tracking (`(edited)` badge)
- Soft delete (`🗑️ This message was deleted`)
- Replies with preview
- Mentions with visual highlight and mention sound

### Media
- YouTube URL parsing for watch/shorts/live/embed/youtu.be
- YouTube IFrame embeds with error fallback
- Direct image URL embed + Bing/Google image URL extraction
- Unified file upload button for image/video/audio with size caps
- Voice recording and inline playback

### UX + presence
- Dark/light mode, sound toggle, status + username persistence
- Typing indicators
- Online user count / presence cleanup
- Search dialog, pinned messages, event scheduling
- Responsive breakpoints (768px, 480px)

### Rooms + private chat
- Topic rooms
- Direct-message conversations
- Announcements room + event list
- Group-style room model supports community/workspace usage

## Security and cleanup notes
- Message text is HTML escaped to prevent injection.
- YouTube players are tracked and destroyed when switching/deleting.
- Presence and typing indicators are cleaned up on disconnect/unload.

## Limits
- Browser-only app (no custom backend server)
- Voice/video calls and screen sharing are not included in this base and should be added via WebRTC signaling if required.

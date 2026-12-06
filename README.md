# Group Chat (Next.js + Firebase Auth + Firestore)

Realtime group chat. Sign up with email/password and a unique username, create
private groups, and invite people by username. Invited users accept or decline
from their sidebar; only members can read or write a group's messages.

## Setup

1. Create a project at https://console.firebase.google.com
2. **Authentication** -> Sign-in method -> enable **Email/Password**
3. **Firestore Database** -> create a database
4. **Project settings** -> Your apps -> add a **Web app** and copy its config
5. Copy `.env.local.example` to `.env.local` and fill in the values
6. Deploy the security rules (required, the app will not work without them):
   ```bash
   npm i -g firebase-tools
   firebase login
   firebase use --add          # pick your project
   firebase deploy --only firestore
   ```
   (or paste `firestore.rules` into Firestore -> Rules in the console)
7. Run it:
   ```bash
   npm install
   npm run dev
   ```
   Open http://localhost:3000

To try invites, open a second browser profile (or incognito window), create a
second account, then invite its username from the first account.

## How it works

Firestore data model:

| Path | Purpose |
| --- | --- |
| `usernames/{username}` | `{ uid }`, enforces unique usernames and powers invite lookup |
| `users/{uid}` | `{ uid, username, createdAt }` |
| `groups/{groupId}` | `{ name, ownerId, memberIds[], createdAt }` |
| `groups/{groupId}/messages/{id}` | `{ text, senderId, senderUsername, createdAt }` |
| `invites/{groupId_inviteeUid}` | pending invite; deleted on accept, decline or cancel |

Flow:

- **Sign up**: Auth account is created, then `usernames/{name}` and `users/{uid}`
  are written in one transaction. If the username is taken the account is rolled back.
- **Create group**: any signed-in user; they become the owner and first member.
- **Invite**: the owner types a username -> looked up in `usernames` -> an invite
  doc is written for that user.
- **Accept**: a batch adds the user to `memberIds` and deletes the invite. The
  security rules only allow this if an invite for that user exists.
- **Leave**: members (except the owner) can remove themselves.

## Security

All access control lives in `firestore.rules`:

- Groups and messages are readable only by members.
- Only the owner can invite; a user can only add *themselves* to a group, and only with a pending invite.
- Messages must come from the signed-in user, use their real username, be 1-2000 chars, and use a server timestamp. They can't be edited or deleted.
- Usernames and user profiles can be looked up one at a time but not listed.

## Notes / ideas for extending

- Message pagination (currently the latest 200 are loaded).
- Group deletion and ownership transfer (the owner can't currently leave or delete the group).
- Typing indicators, read receipts, image uploads (Firebase Storage).
- Each message write costs two extra rule-evaluation reads (group membership and username check).

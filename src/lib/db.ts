import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  increment,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import { db } from "./firebase";
import type {
  AttachmentMeta,
  BookmarkedMessage,
  ForwardReference,
  Group,
  Invite,
  PinnedMessage,
  PollData,
  ReplyReference,
  RoomThemeId,
  UserPreferences,
  UserProfile,
} from "./types";

export const USERNAME_RE = /^[a-z0-9_]{3,20}$/;

export const normalizeUsername = (s: string) =>
  s.trim().toLowerCase().replace(/^@/, "");

export function validateUsername(raw: string): string {
  const username = normalizeUsername(raw);
  if (!USERNAME_RE.test(username)) {
    throw new Error(
      "Username must be 3–20 characters: lowercase letters, numbers or underscore."
    );
  }
  return username;
}

export async function claimUsername(uid: string, raw: string): Promise<string> {
  const username = validateUsername(raw);
  await runTransaction(db, async (tx) => {
    const nameRef = doc(db, "usernames", username);
    const snap = await tx.get(nameRef);
    if (snap.exists()) throw new Error("That username is taken.");
    tx.set(nameRef, { uid });
    tx.set(doc(db, "users", uid), {
      uid,
      username,
      bio: "Chat · Connect · Share",
      statusText: "Online",
      statusExpiresAtMs: null,
      lastActiveAtMs: Date.now(),
      lastRead: {},
      bookmarks: [],
      preferences: {
        soundEnabled: true,
        notificationsEnabled: false,
        doNotDisturb: false,
      },
      createdAt: serverTimestamp(),
    });
  });
  return username;
}

export async function updateProfileDetails(
  uid: string,
  updates: {
    bio?: string;
    statusText?: string;
    statusExpiresAtMs?: number | null;
  }
): Promise<void> {
  const payload: Record<string, string | number | null> = {};
  if (typeof updates.bio === "string") {
    payload.bio = updates.bio.trim().slice(0, 160);
  }
  if (typeof updates.statusText === "string") {
    payload.statusText = updates.statusText.trim().slice(0, 32) || "Online";
  }
  if (updates.statusExpiresAtMs !== undefined) {
    payload.statusExpiresAtMs = updates.statusExpiresAtMs;
  }
  if (Object.keys(payload).length === 0) return;
  await updateDoc(doc(db, "users", uid), payload);
}

export async function touchUserPresence(uid: string): Promise<void> {
  await updateDoc(doc(db, "users", uid), {
    lastActiveAtMs: Date.now(),
  });
}

export async function updateUserPreferences(
  uid: string,
  prefs: Partial<UserPreferences>
): Promise<void> {
  const payload: Record<string, boolean> = {};
  if (typeof prefs.soundEnabled === "boolean") {
    payload["preferences.soundEnabled"] = prefs.soundEnabled;
  }
  if (typeof prefs.notificationsEnabled === "boolean") {
    payload["preferences.notificationsEnabled"] = prefs.notificationsEnabled;
  }
  if (typeof prefs.doNotDisturb === "boolean") {
    payload["preferences.doNotDisturb"] = prefs.doNotDisturb;
  }
  if (Object.keys(payload).length === 0) return;
  await updateDoc(doc(db, "users", uid), payload);
}

export async function markGroupRead(uid: string, groupId: string): Promise<void> {
  await updateDoc(doc(db, "users", uid), {
    [`lastRead.${groupId}`]: serverTimestamp(),
  });
}

export async function markAllGroupsRead(uid: string, groupIds: string[]): Promise<void> {
  if (groupIds.length === 0) return;
  const payload: Record<string, ReturnType<typeof serverTimestamp>> = {};
  for (const gid of groupIds) {
    payload[`lastRead.${gid}`] = serverTimestamp();
  }
  await updateDoc(doc(db, "users", uid), payload);
}

export async function toggleUserBookmark(
  uid: string,
  currentBookmarks: BookmarkedMessage[],
  item: BookmarkedMessage
): Promise<boolean> {
  const exists = currentBookmarks.some((b) => b.id === item.id);
  const next = exists
    ? currentBookmarks.filter((b) => b.id !== item.id)
    : [item, ...currentBookmarks.filter((b) => b.id !== item.id)].slice(0, 50);
  await updateDoc(doc(db, "users", uid), { bookmarks: next });
  return !exists;
}

export async function setRoomTyping(
  groupId: string,
  uid: string,
  username: string,
  isTyping: boolean
): Promise<void> {
  await updateDoc(doc(db, "groups", groupId), {
    [`typing.${uid}`]: isTyping
      ? { username, updatedAtMs: Date.now() }
      : deleteField(),
  });
}

export async function createGroup(name: string, uid: string): Promise<string> {
  const trimmed = name.trim();
  if (!trimmed) throw new Error("Give the group a name.");
  if (trimmed.length > 60) throw new Error("Group name is too long (max 60).");
  const ref = doc(collection(db, "groups"));
  await setDoc(ref, {
    name: trimmed,
    ownerId: uid,
    memberIds: [uid],
    modIds: [],
    mutedIds: [],
    slowModeSec: 0,
    createdAt: serverTimestamp(),
    lastMessageAt: serverTimestamp(),
    lastMessageText: "",
    lastMessageSender: "",
    pinnedMessage: null,
    theme: "violet",
    typing: {},
  });
  return ref.id;
}

export async function renameGroup(groupId: string, newName: string): Promise<void> {
  const trimmed = newName.trim();
  if (!trimmed) throw new Error("Give the group a name.");
  if (trimmed.length > 60) throw new Error("Group name is too long (max 60).");
  await updateDoc(doc(db, "groups", groupId), { name: trimmed });
}

export async function setGroupTheme(groupId: string, theme: RoomThemeId): Promise<void> {
  await updateDoc(doc(db, "groups", groupId), { theme });
}

export async function setGroupSlowMode(groupId: string, seconds: number): Promise<void> {
  await updateDoc(doc(db, "groups", groupId), { slowModeSec: Math.max(0, seconds) });
}

export async function toggleMemberMod(
  groupId: string,
  targetUid: string,
  makeMod: boolean
): Promise<void> {
  await updateDoc(doc(db, "groups", groupId), {
    modIds: makeMod ? arrayUnion(targetUid) : arrayRemove(targetUid),
  });
}

export async function toggleMemberMute(
  groupId: string,
  targetUid: string,
  mute: boolean
): Promise<void> {
  await updateDoc(doc(db, "groups", groupId), {
    mutedIds: mute ? arrayUnion(targetUid) : arrayRemove(targetUid),
  });
}

export async function kickMemberFromGroup(
  groupId: string,
  targetUid: string
): Promise<void> {
  await updateDoc(doc(db, "groups", groupId), {
    memberIds: arrayRemove(targetUid),
    modIds: arrayRemove(targetUid),
    mutedIds: arrayRemove(targetUid),
  });
}

export async function transferGroupOwnership(
  groupId: string,
  newOwnerId: string
): Promise<void> {
  await updateDoc(doc(db, "groups", groupId), {
    ownerId: newOwnerId,
    modIds: arrayRemove(newOwnerId),
  });
}

export async function deleteGroup(groupId: string): Promise<void> {
  await deleteDoc(doc(db, "groups", groupId));
}

export async function setPinnedMessage(
  groupId: string,
  pinned: PinnedMessage | null
): Promise<void> {
  await updateDoc(doc(db, "groups", groupId), { pinnedMessage: pinned });
}

export async function sendInvite(
  group: Group,
  from: UserProfile,
  rawUsername: string
): Promise<string> {
  const username = validateUsername(rawUsername);
  if (username === from.username) throw new Error("You're already in this group.");

  const nameSnap = await getDoc(doc(db, "usernames", username));
  if (!nameSnap.exists()) throw new Error(`No user named @${username}.`);
  const toUid = nameSnap.data().uid as string;

  if (group.memberIds.includes(toUid)) {
    throw new Error(`@${username} is already a member.`);
  }

  const inviteRef = doc(db, "invites", `${group.id}_${toUid}`);
  if ((await getDoc(inviteRef)).exists()) {
    throw new Error(`@${username} already has a pending invite.`);
  }

  await setDoc(inviteRef, {
    groupId: group.id,
    groupName: group.name,
    fromUid: from.uid,
    fromUsername: from.username,
    toUid,
    toUsername: username,
    createdAt: serverTimestamp(),
  });
  return username;
}

export async function acceptInvite(invite: Invite, uid: string) {
  const batch = writeBatch(db);
  batch.update(doc(db, "groups", invite.groupId), {
    memberIds: arrayUnion(uid),
  });
  batch.delete(doc(db, "invites", invite.id));
  await batch.commit();
}

export async function deleteInvite(inviteId: string) {
  await deleteDoc(doc(db, "invites", inviteId));
}

export async function leaveGroup(groupId: string, uid: string) {
  await updateDoc(doc(db, "groups", groupId), {
    memberIds: arrayRemove(uid),
    modIds: arrayRemove(uid),
    mutedIds: arrayRemove(uid),
  });
}

export async function sendMessage(
  groupId: string,
  user: UserProfile,
  text: string,
  options?: {
    replyTo?: ReplyReference | null;
    threadRootId?: string | null;
    attachment?: AttachmentMeta | null;
    poll?: PollData | null;
    forwardedFrom?: ForwardReference | null;
  }
) {
  const trimmed = text.trim();
  const hasAttachment = !!options?.attachment;
  const hasPoll = !!options?.poll;
  if (!trimmed && !hasAttachment && !hasPoll) return;

  const cleanText =
    trimmed.slice(0, 2000) ||
    (hasPoll
      ? `📊 Poll: ${options!.poll!.question}`
      : hasAttachment
      ? `📷 ${options!.attachment!.fileName || "Image attachment"}`
      : "");

  const msgRef = doc(collection(db, "groups", groupId, "messages"));
  const groupRef = doc(db, "groups", groupId);
  const userRef = doc(db, "users", user.uid);

  const previewText = options?.poll
    ? `📊 Poll: ${options.poll.question}`
    : hasAttachment
    ? `📷 ${trimmed || options!.attachment!.fileName || "Image"}`
    : cleanText.slice(0, 90);

  const batch = writeBatch(db);
  batch.set(msgRef, {
    text: cleanText,
    senderId: user.uid,
    senderUsername: user.username,
    reactions: {},
    replyTo: options?.replyTo ?? null,
    threadRootId: options?.threadRootId ?? null,
    replyCount: 0,
    attachment: options?.attachment ?? null,
    poll: options?.poll ?? null,
    forwardedFrom: options?.forwardedFrom ?? null,
    editedAt: null,
    deleted: false,
    createdAt: serverTimestamp(),
  });

  if (options?.threadRootId) {
    batch.update(doc(db, "groups", groupId, "messages", options.threadRootId), {
      replyCount: increment(1),
    });
  }

  batch.update(groupRef, {
    lastMessageAt: serverTimestamp(),
    lastMessageText: previewText.slice(0, 90),
    lastMessageSender: user.username,
  });
  batch.update(userRef, {
    [`lastRead.${groupId}`]: serverTimestamp(),
  });
  await batch.commit();
}

export async function voteOnPoll(
  groupId: string,
  messageId: string,
  uid: string,
  optionId: string
): Promise<void> {
  const msgRef = doc(db, "groups", groupId, "messages", messageId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(msgRef);
    if (!snap.exists()) return;
    const poll = snap.data().poll as PollData | undefined;
    if (!poll || !Array.isArray(poll.options)) return;

    const alreadySelected = poll.options.some(
      (o) => o.id === optionId && o.voterIds.includes(uid)
    );

    const updatedOptions = poll.options.map((opt) => {
      const filtered = opt.voterIds.filter((id) => id !== uid);
      if (opt.id === optionId) {
        return {
          ...opt,
          voterIds: alreadySelected ? filtered : [...filtered, uid],
        };
      }
      return {
        ...opt,
        voterIds: poll.allowMultiple ? opt.voterIds : filtered,
      };
    });

    tx.update(msgRef, {
      poll: {
        ...poll,
        options: updatedOptions,
      },
    });
  });
}

export async function editMessageText(
  groupId: string,
  messageId: string,
  newText: string
): Promise<void> {
  const trimmed = newText.trim();
  if (!trimmed) throw new Error("Message cannot be empty.");
  await updateDoc(doc(db, "groups", groupId, "messages", messageId), {
    text: trimmed.slice(0, 2000),
    editedAt: serverTimestamp(),
    deleted: false,
  });
}

export async function softDeleteMessage(
  groupId: string,
  messageId: string
): Promise<void> {
  await updateDoc(doc(db, "groups", groupId, "messages", messageId), {
    text: "Message removed",
    editedAt: serverTimestamp(),
    deleted: true,
  });
}

export async function toggleMessageReaction(
  groupId: string,
  messageId: string,
  uid: string,
  emoji: string,
  currentlyReacted: boolean
) {
  const msgRef = doc(db, "groups", groupId, "messages", messageId);
  await updateDoc(msgRef, {
    [`reactions.${emoji}`]: currentlyReacted ? arrayRemove(uid) : arrayUnion(uid),
  });
}

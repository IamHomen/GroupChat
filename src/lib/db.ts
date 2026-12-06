import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import { db } from "./firebase";
import type { Group, Invite, UserProfile } from "./types";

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

/** Reserves a unique username and creates the user's profile atomically. */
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
      createdAt: serverTimestamp(),
    });
  });
  return username;
}

export async function createGroup(name: string, uid: string): Promise<string> {
  const trimmed = name.trim();
  if (!trimmed) throw new Error("Give the group a name.");
  if (trimmed.length > 60) throw new Error("Group name is too long (max 60).");
  const ref = await addDoc(collection(db, "groups"), {
    name: trimmed,
    ownerId: uid,
    memberIds: [uid],
    createdAt: serverTimestamp(),
  });
  return ref.id;
}

/** Owner invites a user (looked up by username) to a private group. */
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

/** Used by the invitee to decline, or by the inviter to cancel. */
export async function deleteInvite(inviteId: string) {
  await deleteDoc(doc(db, "invites", inviteId));
}

export async function leaveGroup(groupId: string, uid: string) {
  await updateDoc(doc(db, "groups", groupId), {
    memberIds: arrayRemove(uid),
  });
}

export async function sendMessage(
  groupId: string,
  user: UserProfile,
  text: string
) {
  const trimmed = text.trim();
  if (!trimmed) return;
  await addDoc(collection(db, "groups", groupId, "messages"), {
    text: trimmed.slice(0, 2000),
    senderId: user.uid,
    senderUsername: user.username,
    createdAt: serverTimestamp(),
  });
}

"use client";

import { useEffect, useState } from "react";
import {
  collection,
  doc,
  getDoc,
  limitToLast,
  onSnapshot,
  orderBy,
  query,
  where,
  type Timestamp,
} from "firebase/firestore";
import { db } from "./firebase";
import type { Group, Invite, Message, UserProfile } from "./types";

const ms = (t?: Timestamp | null) => (t ? t.toMillis() : Number.MAX_SAFE_INTEGER);

/** Groups the user belongs to, newest first. */
export function useMyGroups(uid?: string) {
  const [groups, setGroups] = useState<Group[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!uid) return;
    const q = query(collection(db, "groups"), where("memberIds", "array-contains", uid));
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map(
          (d) => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) }) as Group
        );
        list.sort((a, b) => ms(b.createdAt) - ms(a.createdAt));
        setGroups(list);
        setLoading(false);
      },
      (err) => {
        console.error(err);
        setLoading(false);
      }
    );
  }, [uid]);

  return { groups, loading };
}

/** Pending invitations addressed to the user. */
export function useMyInvites(uid?: string) {
  const [invites, setInvites] = useState<Invite[]>([]);

  useEffect(() => {
    if (!uid) return;
    const q = query(collection(db, "invites"), where("toUid", "==", uid));
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map(
          (d) => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) }) as Invite
        );
        list.sort((a, b) => ms(b.createdAt) - ms(a.createdAt));
        setInvites(list);
      },
      (err) => console.error(err)
    );
  }, [uid]);

  return invites;
}

/** Pending invites the owner has sent for one group. */
export function useGroupInvites(groupId?: string, uid?: string) {
  const [invites, setInvites] = useState<Invite[]>([]);

  useEffect(() => {
    if (!groupId || !uid) {
      setInvites([]);
      return;
    }
    const q = query(
      collection(db, "invites"),
      where("groupId", "==", groupId),
      where("fromUid", "==", uid)
    );
    return onSnapshot(
      q,
      (snap) =>
        setInvites(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Invite)),
      (err) => console.error(err)
    );
  }, [groupId, uid]);

  return invites;
}

export type GroupStatus = "loading" | "ok" | "denied";

/** Live group document. Non-members (or missing groups) resolve to "denied". */
export function useGroup(groupId: string) {
  const [group, setGroup] = useState<Group | null>(null);
  const [status, setStatus] = useState<GroupStatus>("loading");

  useEffect(() => {
    setGroup(null);
    setStatus("loading");
    return onSnapshot(
      doc(db, "groups", groupId),
      (snap) => {
        if (!snap.exists()) {
          setGroup(null);
          setStatus("denied");
          return;
        }
        setGroup({ id: snap.id, ...snap.data({ serverTimestamps: "estimate" }) } as Group);
        setStatus("ok");
      },
      () => {
        setGroup(null);
        setStatus("denied");
      }
    );
  }, [groupId]);

  return { group, status };
}

/** Latest 200 messages, live. Pass undefined to stay idle. */
export function useMessages(groupId?: string) {
  const [messages, setMessages] = useState<Message[]>([]);

  useEffect(() => {
    setMessages([]);
    if (!groupId) return;
    const q = query(
      collection(db, "groups", groupId, "messages"),
      orderBy("createdAt", "asc"),
      limitToLast(200)
    );
    return onSnapshot(
      q,
      (snap) =>
        setMessages(
          snap.docs.map(
            (d) => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) }) as Message
          )
        ),
      (err) => console.error(err)
    );
  }, [groupId]);

  return messages;
}

/** Resolves member uids to profiles (usernames). */
export function useMembers(memberIds: string[]) {
  const key = [...memberIds].sort().join(",");
  const [members, setMembers] = useState<UserProfile[]>([]);

  useEffect(() => {
    let cancelled = false;
    const ids = key ? key.split(",") : [];
    Promise.all(ids.map((id) => getDoc(doc(db, "users", id))))
      .then((snaps) => {
        if (cancelled) return;
        setMembers(
          snaps.filter((s) => s.exists()).map((s) => s.data() as UserProfile)
        );
      })
      .catch((e) => console.error(e));
    return () => {
      cancelled = true;
    };
  }, [key]);

  return members;
}

"use client";

import { useCallback, useEffect, useState } from "react";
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
import { touchUserPresence } from "./db";
import type { Group, Invite, Message, PresenceStatus, UserProfile } from "./types";

const ms = (t?: Timestamp | null) => (t ? t.toMillis() : Number.MAX_SAFE_INTEGER);

export function getEffectiveStatusText(
  user: Pick<UserProfile, "statusText" | "statusExpiresAtMs">,
  nowMs: number = Date.now()
): string {
  if (user.statusExpiresAtMs && user.statusExpiresAtMs <= nowMs) {
    return "Online";
  }
  return user.statusText || "Online";
}

export function getPresenceState(
  user: Pick<UserProfile, "lastActiveAtMs" | "preferences" | "statusText" | "statusExpiresAtMs">,
  nowMs: number = Date.now()
): { state: PresenceStatus; label: string } {
  if (user.preferences?.doNotDisturb) {
    return { state: "dnd", label: "Do Not Disturb" };
  }
  const activeMs = user.lastActiveAtMs ?? 0;
  const elapsed = nowMs - activeMs;
  if (!activeMs || elapsed > 5 * 60 * 1000) {
    return { state: "offline", label: "Offline" };
  }
  if (elapsed > 90 * 1000) {
    return { state: "away", label: "Away" };
  }
  return { state: "online", label: getEffectiveStatusText(user, nowMs) };
}

export function usePresenceHeartbeat(uid?: string) {
  useEffect(() => {
    if (!uid) return;
    let lastSent = 0;

    const ping = () => {
      const now = Date.now();
      if (now - lastSent < 45_000) return;
      lastSent = now;
      void touchUserPresence(uid).catch(() => {});
    };

    ping();
    const interval = setInterval(ping, 60_000);
    const onFocus = () => ping();
    const onVisibility = () => {
      if (document.visibilityState === "visible") ping();
    };

    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [uid]);
}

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
        list.sort(
          (a, b) =>
            ms(b.lastMessageAt ?? b.createdAt) - ms(a.lastMessageAt ?? a.createdAt)
        );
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

export function useLiveUserProfile(uid?: string) {
  const [liveProfile, setLiveProfile] = useState<UserProfile | null>(null);

  useEffect(() => {
    if (!uid) return;
    return onSnapshot(
      doc(db, "users", uid),
      (snap) => {
        if (snap.exists()) {
          setLiveProfile(snap.data({ serverTimestamps: "estimate" }) as UserProfile);
        }
      },
      (err) => console.error(err)
    );
  }, [uid]);

  return liveProfile;
}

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

const PAGE_STEP = 50;

export function useMessages(groupId?: string) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [limitCount, setLimitCount] = useState(PAGE_STEP);

  useEffect(() => {
    setLimitCount(PAGE_STEP);
    setMessages([]);
  }, [groupId]);

  useEffect(() => {
    if (!groupId) return;
    const q = query(
      collection(db, "groups", groupId, "messages"),
      orderBy("createdAt", "asc"),
      limitToLast(limitCount)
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
  }, [groupId, limitCount]);

  const loadOlder = useCallback(() => {
    setLimitCount((c) => c + PAGE_STEP);
  }, []);

  const hasMore = messages.length >= limitCount;

  return { messages, loadOlder, hasMore };
}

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

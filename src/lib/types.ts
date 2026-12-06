import type { Timestamp } from "firebase/firestore";

export interface UserProfile {
  uid: string;
  username: string;
  createdAt?: Timestamp | null;
}

export interface Group {
  id: string;
  name: string;
  ownerId: string;
  memberIds: string[];
  createdAt?: Timestamp | null;
}

export interface Invite {
  id: string; // `${groupId}_${toUid}`
  groupId: string;
  groupName: string;
  fromUid: string;
  fromUsername: string;
  toUid: string;
  toUsername: string;
  createdAt?: Timestamp | null;
}

export interface Message {
  id: string;
  text: string;
  senderId: string;
  senderUsername: string;
  createdAt: Timestamp | null;
}

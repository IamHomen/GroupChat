import type { Timestamp } from "firebase/firestore";

export type RoomThemeId = "violet" | "cyan" | "rose" | "emerald" | "amber";

export type PresenceStatus = "online" | "away" | "dnd" | "offline";

export interface BookmarkedMessage {
  id: string; // `${groupId}_${messageId}`
  groupId: string;
  groupName: string;
  messageId: string;
  senderUsername: string;
  text: string;
  savedAtMs: number;
}

export interface UserPreferences {
  soundEnabled?: boolean;
  notificationsEnabled?: boolean;
  doNotDisturb?: boolean;
}

export interface UserProfile {
  uid: string;
  username: string;
  bio?: string;
  statusText?: string;
  statusExpiresAtMs?: number | null;
  lastActiveAtMs?: number | null;
  lastRead?: Record<string, Timestamp | null>;
  bookmarks?: BookmarkedMessage[];
  preferences?: UserPreferences;
  createdAt?: Timestamp | null;
}

export interface PinnedMessage {
  messageId: string;
  text: string;
  senderUsername: string;
  pinnedBy: string;
}

export interface TypingEntry {
  username: string;
  updatedAtMs: number;
}

export interface Group {
  id: string;
  name: string;
  ownerId: string;
  memberIds: string[];
  modIds?: string[];
  mutedIds?: string[];
  slowModeSec?: number;
  createdAt?: Timestamp | null;
  lastMessageAt?: Timestamp | null;
  lastMessageText?: string;
  lastMessageSender?: string;
  pinnedMessage?: PinnedMessage | null;
  theme?: RoomThemeId;
  typing?: Record<string, TypingEntry>;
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

export interface ReplyReference {
  messageId: string;
  senderUsername: string;
  snippet: string;
}

export interface AttachmentMeta {
  url: string;
  key: string;
  mimeType: string;
  size: number;
  fileName?: string;
}

export interface PollOption {
  id: string;
  label: string;
  voterIds: string[];
}

export interface PollData {
  question: string;
  allowMultiple: boolean;
  options: PollOption[];
}

export interface ForwardReference {
  groupId: string;
  groupName: string;
  senderUsername: string;
}

export interface Message {
  id: string;
  text: string;
  senderId: string;
  senderUsername: string;
  reactions?: Record<string, string[]>; // emoji -> array of uids
  replyTo?: ReplyReference | null;
  threadRootId?: string | null;
  replyCount?: number;
  attachment?: AttachmentMeta | null;
  poll?: PollData | null;
  forwardedFrom?: ForwardReference | null;
  editedAt?: Timestamp | null;
  deleted?: boolean;
  createdAt: Timestamp | null;
}

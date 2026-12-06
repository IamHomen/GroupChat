"use client";

import { useParams } from "next/navigation";
import ChatRoom from "@/components/ChatRoom";

export default function GroupPage() {
  const { groupId } = useParams<{ groupId: string }>();
  return <ChatRoom key={groupId} groupId={groupId} />;
}

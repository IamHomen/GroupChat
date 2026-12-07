"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import Sidebar from "@/components/Sidebar";
import ClaimUsername from "@/components/ClaimUsername";

export default function ChatLayout({ children }: { children: React.ReactNode }) {
  const { user, profile, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (!loading && !user) {
      const nextParam =
        pathname && pathname.startsWith("/chat/")
          ? `?next=${encodeURIComponent(pathname)}`
          : "";
      router.replace(`/login${nextParam}`);
    }
  }, [loading, user, router, pathname]);

  if (loading || !user) return <div className="center muted">Loading…</div>;
  if (!profile) return <ClaimUsername />;

  const inRoom = pathname !== "/chat";

  return (
    <div className={inRoom ? "app in-room" : "app"}>
      <Sidebar />
      <main className="main">{children}</main>
    </div>
  );
}

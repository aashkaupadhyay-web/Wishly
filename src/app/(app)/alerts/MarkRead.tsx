"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function MarkRead() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      className="btn-ghost"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await fetch("/api/notifications", { method: "PATCH" });
        setBusy(false);
        router.refresh();
      }}
    >
      Mark all as read
    </button>
  );
}

"use client";

import { useEffect } from "react";
import { createClient } from "@/app/utils/supabase";

// Use a global variable to track the channel outside the React lifecycle
let activeChannel: ReturnType<ReturnType<typeof createClient>["channel"]> | null = null;

export function useRealtimeSync() {
  const supabase = createClient();

  useEffect(() => {
    // 1. If a channel already exists (e.g., from another component), don't create a new one.
    if (activeChannel) return;

    // 2. Generate a unique channel name to avoid clashes
    const channelName = `epas-sync-${crypto.randomUUID()}`;

    const triggerUpdate = () => {
      // Dispatch a custom event that pages can listen to and re-fetch their local state
      window.dispatchEvent(new Event("realtime-update"));
    };

    const channel = supabase
      .channel(channelName)
      .on("postgres_changes", { event: "*", schema: "public", table: "tasks" }, triggerUpdate)
      .on("postgres_changes", { event: "*", schema: "public", table: "evidence" }, triggerUpdate)
      .on("postgres_changes", { event: "*", schema: "public", table: "profiles" }, triggerUpdate)
      .on("postgres_changes", { event: "*", schema: "public", table: "projects" }, triggerUpdate)
      .on("postgres_changes", { event: "*", schema: "public", table: "task_comments" }, triggerUpdate)
      .on("postgres_changes", { event: "*", schema: "public", table: "meetings" }, triggerUpdate)
      .on("postgres_changes", { event: "*", schema: "public", table: "project_sites" }, triggerUpdate)
      .subscribe();

    activeChannel = channel;

    return () => {
      // 3. Cleanup: Unsubscribe and remove the channel
      if (activeChannel) {
        supabase.removeChannel(activeChannel);
        activeChannel = null;
      }
    };
  }, [supabase]);
}
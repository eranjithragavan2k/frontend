
"use client";

import { useEffect, useState } from "react";
import { WS_URL } from "@/lib/api";

export interface FridayEvent {
  type: string;
  status?: string;
  message?: string;
  data?: unknown;
  timestamp?: string;
}

export function useFriday() {
  const [events, setEvents] = useState<FridayEvent[]>([]);

  useEffect(() => {
    let mounted = true;
    let socket: WebSocket | undefined;

    try {
      socket = new WebSocket(WS_URL);

      socket.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data) as FridayEvent;

          if (mounted) {
            setEvents((previous) => [...previous, parsed].slice(-50));
          }
        } catch {
          console.error("Invalid FRIDAY WebSocket message");
        }
      };

    } catch (error) {
      console.error("Could not connect to the FRIDAY activity socket", error);
    }

    return () => {
      mounted = false;
      socket?.close();
    };
  }, []);

  return { events };
}

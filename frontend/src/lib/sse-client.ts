"use client";

import { useEffect, useRef, useState } from "react";
import { API_BASE } from "./api-client";

export type LiveConnectionState = "connected" | "reconnecting" | "offline";

export function useRescueEvents(
  enabled: boolean,
  onEvent: () => void,
): LiveConnectionState {
  const [state, setState] = useState<LiveConnectionState>("connected");
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  useEffect(() => {
    if (!enabled) return;

    let closed = false;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let offlineTimer: ReturnType<typeof setTimeout> | null = null;
    let es: EventSource | null = null;

    const startPolling = () => {
      if (pollTimer) return;
      pollTimer = setInterval(() => {
        if (!closed) onEventRef.current();
      }, 15000);
    };

    const stopPolling = () => {
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
    };

    const clearOfflineTimer = () => {
      if (offlineTimer) {
        clearTimeout(offlineTimer);
        offlineTimer = null;
      }
    };

    try {
      es = new EventSource(`${API_BASE}/api/v1/events`, { withCredentials: true });
      es.onopen = () => {
        if (closed) return;
        clearOfflineTimer();
        setState("connected");
        stopPolling();
      };
      es.onerror = () => {
        if (closed) return;
        startPolling();
        if (!offlineTimer) {
          offlineTimer = setTimeout(() => {
            if (!closed) setState("offline");
          }, 10000);
        }
      };
      const eventNames = [
        "DONATION_PENDING_REVIEW",
        "DONATION_AVAILABLE",
        "DONATION_REJECTED",
        "DONATION_CLAIMED",
        "DONATION_INSPECTION_PASSED",
        "DONATION_REJECTED_AT_PICKUP",
        "DONATION_PICKED_UP",
        "DONATION_COMPLETED",
        "DONATION_DELIVERY_FAILED",
        "DONATION_CANCELLED",
        "DONATION_EXPIRED",
        "RECEIVER_ARRIVED",
        "PAYMENT_ESCROW_HELD",
        "RESCUE_PASS_REDEEMED",
      ];
      for (const name of eventNames) {
        es.addEventListener(name, () => {
          if (!closed) onEventRef.current();
        });
      }
    } catch {
      setState("reconnecting");
      startPolling();
    }

    return () => {
      closed = true;
      clearOfflineTimer();
      stopPolling();
      if (es) es.close();
    };
  }, [enabled]);

  return state;
}

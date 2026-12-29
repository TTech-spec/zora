"use client";
import * as React from "react";
import { useDataChannel } from "@livekit/components-react";
import type { Participant } from "livekit-client";

type OnMessage = (msg: { payload: Uint8Array; topic?: string; from?: Participant }) => void;

/**
 * LiveKit's useDataChannel builds a new `send` whenever the handler changes, and that `send` throws
 * (losing the message) until React has run its effects. A handler written inline changes on every
 * render, so a tap just after the screen updates could vanish. Keeping one handler avoids that.
 */
export function useRoomData(topic: string, onMessage: OnMessage) {
  const latest = React.useRef(onMessage);
  React.useLayoutEffect(() => {
    latest.current = onMessage;
  });
  const stable = React.useCallback<OnMessage>((msg) => latest.current(msg), []);
  return useDataChannel(topic, stable);
}

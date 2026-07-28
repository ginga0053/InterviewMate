"use client";

import type { CSSProperties } from "react";

export type VoiceOrbState = "idle" | "connecting" | "ai" | "user";

const BAR_COUNT = 5;

interface VoiceOrbProps {
  state: VoiceOrbState;
  /** スクリーンリーダー向けの説明。画面には表示しない。 */
  label: string;
}

/**
 * 会話の状態を表す球体。
 * AIが発話中はリングが広がり、内側のバーが波打つ。
 */
export function VoiceOrb({ state, label }: VoiceOrbProps) {
  return (
    <div className="orbWrap">
      <div className={`orb orb--${state}`} aria-hidden="true">
        <span className="orb__ring orb__ring--1" />
        <span className="orb__ring orb__ring--2" />
        <span className="orb__ring orb__ring--3" />
        <span className="orb__core">
          <span className="orb__bars">
            {Array.from({ length: BAR_COUNT }, (_, index) => (
              <i
                key={index}
                className="orb__bar"
                style={{ "--i": index } as CSSProperties}
              />
            ))}
          </span>
        </span>
      </div>
      <span className="srOnly" role="status" aria-live="polite">
        {label}
      </span>
    </div>
  );
}

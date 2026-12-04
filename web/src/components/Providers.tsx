"use client";

import React from "react";
import { MotionConfig } from "motion/react";
import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import { Toaster } from "sonner";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <TooltipPrimitive.Provider delayDuration={180}>
        {children}
        <Toaster
          position="bottom-right"
          toastOptions={{
            className:
              "font-sans rounded-md border border-sl-hairline-strong bg-sl-surface text-sl-ink text-xs shadow-lg",
          }}
        />
      </TooltipPrimitive.Provider>
    </MotionConfig>
  );
}

"use client";

import React from "react";
import * as TooltipPrimitive from "@radix-ui/react-tooltip";

interface HintTooltipProps {
  label: string;
  children: React.ReactNode;
}

export function HintTooltip({ label, children }: HintTooltipProps) {
  return (
    <TooltipPrimitive.Provider delayDuration={800}>
      <TooltipPrimitive.Root>
        <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
        <TooltipPrimitive.Portal>
          <TooltipPrimitive.Content
            sideOffset={6}
            className="z-50 max-w-xs rounded-inner bg-sl-cmd px-3 py-2 text-xs font-medium leading-snug text-white select-none shadow-[var(--shadow-card)]"
          >
            {label}
            <TooltipPrimitive.Arrow className="fill-sl-cmd" />
          </TooltipPrimitive.Content>
        </TooltipPrimitive.Portal>
      </TooltipPrimitive.Root>
    </TooltipPrimitive.Provider>
  );
}

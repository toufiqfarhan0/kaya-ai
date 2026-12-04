"use client";

import React from "react";
import * as TooltipPrimitive from "@radix-ui/react-tooltip";

interface HintTooltipProps {
  label: string;
  children: React.ReactNode;
}

export function HintTooltip({ label, children }: HintTooltipProps) {
  return (
    <TooltipPrimitive.Provider delayDuration={180}>
      <TooltipPrimitive.Root>
        <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
        <TooltipPrimitive.Portal>
          <TooltipPrimitive.Content
            sideOffset={6}
            className="z-50 max-w-xs rounded-none border border-sl-ink bg-sl-cmd px-2.5 py-1.5 text-xs font-medium leading-snug text-white select-none"
          >
            {label}
            <TooltipPrimitive.Arrow className="fill-sl-cmd" />
          </TooltipPrimitive.Content>
        </TooltipPrimitive.Portal>
      </TooltipPrimitive.Root>
    </TooltipPrimitive.Provider>
  );
}

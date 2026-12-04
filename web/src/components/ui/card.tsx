import * as React from "react";
import { cn } from "@/lib/cn";

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-ui="card"
      className={cn("flex flex-col co-stock text-sl-ink", className)}
      {...props}
    />
  );
}

export function CardHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-ui="card-header"
      className={cn(
        "flex flex-wrap items-center justify-between gap-2 border-b border-sl-hairline px-5 py-3.5",
        className
      )}
      {...props}
    />
  );
}

export function CardTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h2
      data-ui="card-title"
      className={cn("text-sm font-medium tracking-tight text-sl-ink", className)}
      {...props}
    />
  );
}

export function CardContent({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div data-ui="card-content" className={cn("p-5", className)} {...props} />
  );
}

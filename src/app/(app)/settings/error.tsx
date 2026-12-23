"use client";

import { AppErrorFallback } from "@/components/ui/AppErrorFallback";

export default function SettingsError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <AppErrorFallback error={error} reset={reset} sectionName="Settings" />
  );
}

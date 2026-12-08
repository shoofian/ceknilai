"use client";
import { ConfirmProvider } from "@/components/ConfirmProvider";
import SplashTransition from "@/components/SplashTransition";

export function ClientProviders({ children }) {
  return (
    <ConfirmProvider>
      <SplashTransition />
      {children}
    </ConfirmProvider>
  );
}

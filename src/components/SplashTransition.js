"use client";

import React, { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import CraftedCredit from "@/components/CraftedCredit";

const RELOAD_HOLD_MS = 950;
const RELOAD_FADE_MS = 320;
const ROUTE_HOLD_MS = 380;
const ROUTE_FADE_MS = 240;

export default function SplashTransition() {
  const pathname = usePathname();
  const prevPathnameRef = useRef(pathname);
  const isFirstMountRef = useRef(true);
  const timersRef = useRef([]);

  const [splashState, setSplashState] = useState({
    visible: true,
    leaving: false,
    mode: "reload", // 'reload' | 'route'
    runId: 0,
  });

  const clearTimers = () => {
    timersRef.current.forEach((id) => clearTimeout(id));
    timersRef.current = [];
  };

  const dismissNow = () => {
    clearTimers();
    setSplashState((prev) =>
      prev.visible ? { ...prev, leaving: true } : prev
    );
    const hideTimer = setTimeout(() => {
      setSplashState((prev) => ({ ...prev, visible: false, leaving: false }));
    }, 180);
    timersRef.current.push(hideTimer);
  };

  // Single effect handling initial reload splash & subsequent route-change transitions
  useEffect(() => {
    const scheduleDismissTimers = (mode) => {
      clearTimers();
      const search = window.location.search || "";
      if (search.includes("popup=true")) {
        const hideTimer = setTimeout(() => {
          setSplashState((prev) => ({ ...prev, visible: false, leaving: false }));
        }, 0);
        timersRef.current.push(hideTimer);
        return;
      }

      const reducedMotion =
        window.matchMedia &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      const holdMs = reducedMotion
        ? 140
        : mode === "reload"
          ? RELOAD_HOLD_MS
          : ROUTE_HOLD_MS;
      const fadeMs = reducedMotion
        ? 120
        : mode === "reload"
          ? RELOAD_FADE_MS
          : ROUTE_FADE_MS;

      const leaveTimer = setTimeout(() => {
        setSplashState((prev) => ({ ...prev, leaving: true }));
      }, holdMs);

      const hideTimer = setTimeout(() => {
        setSplashState((prev) => ({ ...prev, visible: false, leaving: false }));
      }, holdMs + fadeMs);

      timersRef.current.push(leaveTimer, hideTimer);
    };

    if (isFirstMountRef.current) {
      isFirstMountRef.current = false;
      prevPathnameRef.current = pathname;
      scheduleDismissTimers("reload");
      return () => clearTimers();
    }

    if (prevPathnameRef.current !== pathname) {
      prevPathnameRef.current = pathname;
      clearTimers();
      const startTimer = setTimeout(() => {
        const search = window.location.search || "";
        if (search.includes("popup=true")) return;
        setSplashState((prev) => ({
          visible: true,
          leaving: false,
          mode: "route",
          runId: prev.runId + 1,
        }));
        scheduleDismissTimers("route");
      }, 0);
      timersRef.current.push(startTimer);
    }

    return () => clearTimers();
  }, [pathname]);

  if (!splashState.visible) return null;

  const isRouteMode = splashState.mode === "route";

  return (
    <div
      key={splashState.runId}
      onClick={dismissNow}
      role="status"
      aria-live="polite"
      aria-label="Memuat halaman CekNilai"
      className={`no-print ceknilai-splash-overlay ${isRouteMode ? "mode-route" : "mode-reload"} ${splashState.leaving ? "is-leaving" : ""}`}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          textAlign: "center",
          gap: isRouteMode ? "10px" : "14px",
        }}
      >
        {/* Emblem */}
        <div className="ceknilai-splash-logo">
          <div className="ceknilai-splash-halo" />
          <span>N</span>
        </div>

        {/* Brand Wordmark & Subtitle */}
        <div
          className="ceknilai-splash-text"
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: "3px",
          }}
        >
          <div
            style={{
              fontSize: isRouteMode ? "1.3rem" : "1.75rem",
              fontWeight: "900",
              letterSpacing: "-0.03em",
              lineHeight: 1.1,
              background:
                "linear-gradient(135deg, var(--text-primary) 20%, var(--primary, #3b82f6) 100%)",
              WebkitBackgroundClip: "text",
              WebkitTextFillColor: "transparent",
            }}
          >
            CekNilai
          </div>
          {!isRouteMode && (
            <div
              style={{
                fontSize: "0.78rem",
                fontWeight: "600",
                color: "var(--text-muted)",
                letterSpacing: "0.06em",
                textTransform: "uppercase",
              }}
            >
              Sistem Penilaian Digital
            </div>
          )}
        </div>

        {/* Clean Progress Line */}
        <div className="ceknilai-splash-progress-track">
          <div className="ceknilai-splash-progress-fill" />
        </div>

        {/* Credit Phrase */}
        <div className="ceknilai-splash-text" style={{ marginTop: isRouteMode ? "2px" : "4px" }}>
          <CraftedCredit size={isRouteMode ? "0.78rem" : "0.86rem"} />
        </div>
      </div>
    </div>
  );
}

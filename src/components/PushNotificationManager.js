"use client";

import { useState, useEffect, useRef } from "react";

function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function areUint8ArraysEqual(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export default function PushNotificationManager({
  nisn,
  studentName = "",
  tanggalLahir = null,
  pin = null,
  loginMode = "dob",
  forceShow = false,
  onForceShowHandled = null,
  onStatusChange = null,
}) {
  const [mode, setMode] = useState("hidden"); // "hidden" | "supported" | "ios_needs_pwa"
  const [permission, setPermission] = useState("default");
  const [loading, setLoading] = useState(false);
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [ownedByOtherStudent, setOwnedByOtherStudent] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [dismissed, setDismissed] = useState(false);

  const onStatusChangeRef = useRef(onStatusChange);
  const onForceShowHandledRef = useRef(onForceShowHandled);

  useEffect(() => {
    onStatusChangeRef.current = onStatusChange;
    onForceShowHandledRef.current = onForceShowHandled;
  });

  useEffect(() => {
    let cancelled = false;
    const cleanNisn = String(nisn || "").trim();

    const detectAndSync = async () => {
      if (typeof window === "undefined" || !cleanNisn) {
        if (!cancelled) {
          setMode("hidden");
          onStatusChangeRef.current?.({ supported: false, subscribed: false, isIosNeedsPwa: false });
        }
        return;
      }

      const ua = window.navigator.userAgent.toLowerCase();
      const isIpadOsDesktopUa =
        window.navigator.platform === "MacIntel" && window.navigator.maxTouchPoints > 1;
      const isIosDevice = /iphone|ipad|ipod/.test(ua) || isIpadOsDesktopUa;
      const isStandalone =
        window.matchMedia("(display-mode: standalone)").matches ||
        window.navigator.standalone === true;

      const hasPushSupport = "serviceWorker" in navigator && "PushManager" in window;

      if (!hasPushSupport) {
        if (isIosDevice && !isStandalone) {
          let isIosDismissed = false;
          try {
            isIosDismissed =
              localStorage.getItem(`ceknilai_push_ios_dismissed_${cleanNisn}`) === "true";
          } catch (_) {}
          if (!cancelled) {
            setMode("ios_needs_pwa");
            setIsSubscribed(false);
            setOwnedByOtherStudent(false);
            setDismissed(isIosDismissed);
            onStatusChangeRef.current?.({
              supported: false,
              subscribed: false,
              isIosNeedsPwa: true,
            });
          }
        } else if (!cancelled) {
          setMode("hidden");
          onStatusChangeRef.current?.({
            supported: false,
            subscribed: false,
            isIosNeedsPwa: false,
          });
        }
        return;
      }

      let isDismissedForNisn = false;
      try {
        isDismissedForNisn =
          localStorage.getItem(`ceknilai_push_banner_dismissed_${cleanNisn}`) === "true";
      } catch (_) {}

      const currentPerm =
        typeof Notification !== "undefined" ? Notification.permission : "default";

      if (!cancelled) {
        setMode("supported");
        setPermission(currentPerm);
        setStatusMessage("");
        setLoading(false);
        setDismissed(isDismissedForNisn);
      }

      try {
        const reg = await navigator.serviceWorker.register("/sw.js");
        const readyReg = (await navigator.serviceWorker.ready) || reg;
        const sub = await readyReg.pushManager.getSubscription();

        if (cancelled) return;

        if (!sub || !sub.endpoint) {
          try {
            localStorage.removeItem(`ceknilai_push_subscribed_${cleanNisn}`);
          } catch (_) {}
          setIsSubscribed(false);
          setOwnedByOtherStudent(false);
          onStatusChangeRef.current?.({
            supported: true,
            subscribed: false,
            isIosNeedsPwa: false,
          });
          return;
        }

        const res = await fetch("/api/push/subscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "status",
            nisn: cleanNisn,
            endpoint: sub.endpoint,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;

        if (res.ok) {
          const active = Boolean(data.subscribed);
          const ownedByOther = Boolean(data.ownedByOtherStudent);
          setIsSubscribed(active);
          setOwnedByOtherStudent(ownedByOther);
          try {
            if (active) {
              localStorage.setItem(`ceknilai_push_subscribed_${cleanNisn}`, "true");
            } else {
              localStorage.removeItem(`ceknilai_push_subscribed_${cleanNisn}`);
            }
          } catch (_) {}
          onStatusChangeRef.current?.({
            supported: true,
            subscribed: active,
            isIosNeedsPwa: false,
          });
        } else {
          let fallbackSub = false;
          try {
            fallbackSub =
              localStorage.getItem(`ceknilai_push_subscribed_${cleanNisn}`) === "true";
          } catch (_) {}
          setIsSubscribed(fallbackSub);
          setOwnedByOtherStudent(false);
          onStatusChangeRef.current?.({
            supported: true,
            subscribed: fallbackSub,
            isIosNeedsPwa: false,
          });
        }
      } catch (_) {
        if (!cancelled) {
          onStatusChangeRef.current?.({
            supported: true,
            subscribed: false,
            isIosNeedsPwa: false,
          });
        }
      }
    };

    queueMicrotask(() => {
      if (!cancelled) void detectAndSync();
    });

    return () => {
      cancelled = true;
    };
  }, [nisn]);

  useEffect(() => {
    if (!forceShow) return;
    const cleanNisn = String(nisn || "").trim();
    queueMicrotask(() => {
      try {
        if (cleanNisn) {
          localStorage.removeItem(`ceknilai_push_banner_dismissed_${cleanNisn}`);
          localStorage.removeItem(`ceknilai_push_ios_dismissed_${cleanNisn}`);
        }
      } catch (_) {}
      setDismissed(false);
      setStatusMessage("");
      onForceShowHandledRef.current?.();
    });
  }, [forceShow, nisn]);

  const handleDismiss = () => {
    const cleanNisn = String(nisn || "").trim();
    setDismissed(true);
    try {
      if (cleanNisn) {
        const key =
          mode === "ios_needs_pwa"
            ? `ceknilai_push_ios_dismissed_${cleanNisn}`
            : `ceknilai_push_banner_dismissed_${cleanNisn}`;
        localStorage.setItem(key, "true");
      }
    } catch (_) {}
  };

  if (!nisn || mode === "hidden" || dismissed) return null;

  const handleSubscribe = async () => {
    setLoading(true);
    setStatusMessage("");
    const cleanNisn = String(nisn || "").trim();

    try {
      const perm = await Notification.requestPermission();
      setPermission(perm);

      if (perm !== "granted") {
        setStatusMessage("Izin notifikasi tidak diberikan. Buka pengaturan browser untuk mengizinkan.");
        setLoading(false);
        return;
      }

      const reg = await navigator.serviceWorker.register("/sw.js");
      const readyReg = await navigator.serviceWorker.ready;
      const activeReg = readyReg || reg;

      const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      if (!vapidKey) {
        throw new Error("VAPID public key belum dikonfigurasi.");
      }

      const convertedVapidKey = urlBase64ToUint8Array(vapidKey);
      const existingSub = await activeReg.pushManager.getSubscription();
      if (existingSub) {
        const existingServerKey = existingSub.options?.applicationServerKey
          ? new Uint8Array(existingSub.options.applicationServerKey)
          : null;
        if (existingServerKey && !areUint8ArraysEqual(existingServerKey, convertedVapidKey)) {
          await existingSub.unsubscribe().catch(() => {});
        }
      }

      const subscription =
        (await activeReg.pushManager.getSubscription()) ||
        (await activeReg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: convertedVapidKey,
        }));

      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "subscribe",
          nisn: cleanNisn,
          tanggalLahir: loginMode === "dob" ? tanggalLahir || null : null,
          pin: pin || null,
          loginMode,
          subscription:
            typeof subscription.toJSON === "function" ? subscription.toJSON() : subscription,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Gagal menyimpan langganan notifikasi");
      }

      try {
        if (cleanNisn) {
          localStorage.setItem(`ceknilai_push_subscribed_${cleanNisn}`, "true");
        }
      } catch (_) {}
      setIsSubscribed(true);
      setOwnedByOtherStudent(false);
      setStatusMessage(
        "✅ Notifikasi aktif! Anda akan menerima ringkasan nilai baru setiap pukul 07.00."
      );
      onStatusChangeRef.current?.({
        supported: true,
        subscribed: true,
        isIosNeedsPwa: false,
      });
    } catch (err) {
      console.error("Gagal mengaktifkan notifikasi push:", err);
      setStatusMessage(
        `Gagal: ${err.message || "Terjadi kendala saat mendaftarkan notifikasi."}`
      );
    } finally {
      setLoading(false);
    }
  };

  const handleUnsubscribe = async () => {
    setLoading(true);
    setStatusMessage("");
    const cleanNisn = String(nisn || "").trim();

    try {
      const readyReg = await navigator.serviceWorker.ready;
      const sub = await readyReg.pushManager.getSubscription();

      if (sub?.endpoint) {
        await fetch("/api/push/subscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "unsubscribe",
            nisn: cleanNisn,
            endpoint: sub.endpoint,
          }),
        }).catch(() => {});

        await sub.unsubscribe().catch(() => {});
      }

      try {
        if (cleanNisn) {
          localStorage.removeItem(`ceknilai_push_subscribed_${cleanNisn}`);
        }
      } catch (_) {}

      setIsSubscribed(false);
      setOwnedByOtherStudent(false);
      setStatusMessage("Notifikasi pagi di perangkat ini telah dimatikan.");
      onStatusChangeRef.current?.({
        supported: true,
        subscribed: false,
        isIosNeedsPwa: false,
      });
    } catch (err) {
      console.error("Gagal menonaktifkan notifikasi push:", err);
      setStatusMessage("Gagal menonaktifkan notifikasi di perangkat ini.");
    } finally {
      setLoading(false);
    }
  };

  if (mode === "ios_needs_pwa") {
    return (
      <div
        className="glass-card no-print animate-fade-in"
        style={{
          marginBottom: "14px",
          padding: "12px 14px",
          borderLeft: "4px solid var(--primary)",
          backgroundColor: "rgba(59, 130, 246, 0.05)",
          display: "flex",
          alignItems: "flex-start",
          justifyContent: "space-between",
          gap: "10px",
          borderRadius: "10px",
        }}
      >
        <div style={{ fontSize: "0.79rem", color: "var(--text-secondary)", lineHeight: 1.45 }}>
          <div style={{ fontWeight: "800", color: "var(--text-primary)", marginBottom: "2px" }}>
            📲 Aktifkan Notifikasi Pagi (07.00) di iPhone/iPad
          </div>
          Di Safari iOS/iPadOS, ketuk tombol <strong>Bagikan (Share ⎋)</strong> lalu pilih{" "}
          <strong>&quot;Tambahkan ke Layar Utama&quot; (+)</strong>, kemudian buka CekNilai dari layar utama untuk mengaktifkan notifikasi nilai harian.
        </div>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Tutup panduan notifikasi iOS"
          style={{
            background: "none",
            border: "none",
            fontSize: "0.95rem",
            color: "var(--text-muted)",
            cursor: "pointer",
            padding: "4px 6px",
            flexShrink: 0,
            lineHeight: 1,
          }}
        >
          ✕
        </button>
      </div>
    );
  }

  if (isSubscribed) {
    return (
      <div
        className="glass-card no-print animate-fade-in"
        style={{
          marginBottom: "14px",
          padding: "9px 14px",
          borderLeft: "4px solid var(--success)",
          backgroundColor: "rgba(16, 185, 129, 0.05)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "10px",
          flexWrap: "wrap",
          borderRadius: "10px",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "8px",
            fontSize: "0.82rem",
            fontWeight: "700",
            color: "var(--text-primary)",
          }}
        >
          <span>🔔</span>
          <span>
            Notifikasi nilai harian (07.00) aktif
            {studentName ? ` untuk ${studentName}` : " di perangkat ini"}
          </span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
          <button
            type="button"
            onClick={handleUnsubscribe}
            disabled={loading}
            style={{
              background: "none",
              border: "1px solid var(--border-color)",
              borderRadius: "6px",
              fontSize: "0.72rem",
              fontWeight: "700",
              color: "var(--text-secondary)",
              cursor: loading ? "wait" : "pointer",
              padding: "3px 8px",
            }}
          >
            {loading ? "Mematikan..." : "Matikan"}
          </button>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Tutup banner notifikasi"
            title="Sembunyikan banner ini (bisa dibuka kembali lewat tombol lonceng)"
            style={{
              background: "none",
              border: "none",
              fontSize: "0.95rem",
              color: "var(--text-muted)",
              cursor: "pointer",
              padding: "4px 6px",
              lineHeight: 1,
            }}
          >
            ✕
          </button>
        </div>
      </div>
    );
  }

  if (permission === "denied") {
    return (
      <div
        className="glass-card no-print animate-fade-in"
        style={{
          marginBottom: "14px",
          padding: "10px 14px",
          borderLeft: "4px solid var(--text-muted)",
          backgroundColor: "var(--bg-secondary)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "10px",
          borderRadius: "10px",
        }}
      >
        <div style={{ fontSize: "0.78rem", color: "var(--text-secondary)", lineHeight: 1.4 }}>
          🔕 Izin notifikasi sedang diblokir browser. Aktifkan izin notifikasi di pengaturan situs
          browser bila ingin menerima ringkasan nilai baru setiap pukul 07.00.
        </div>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Tutup info izin notifikasi"
          style={{
            background: "none",
            border: "none",
            fontSize: "0.95rem",
            color: "var(--text-muted)",
            cursor: "pointer",
            padding: "4px 6px",
            flexShrink: 0,
          }}
        >
          ✕
        </button>
      </div>
    );
  }

  return (
    <div
      className="glass-card no-print animate-fade-in"
      style={{
        marginBottom: "16px",
        padding: "14px 18px",
        borderLeft: "4px solid var(--primary)",
        backgroundColor: "rgba(59, 130, 246, 0.04)",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: "12px",
        flexWrap: "wrap",
        borderRadius: "12px",
      }}
    >
      <div style={{ display: "flex", alignItems: "flex-start", gap: "12px", flex: "1 1 260px" }}>
        <span style={{ fontSize: "1.45rem", lineHeight: 1 }}>📲</span>
        <div>
          <div style={{ fontWeight: "700", fontSize: "0.92rem", color: "var(--text-primary)" }}>
            Dapatkan Notifikasi Nilai Baru Setiap Jam 07.00
          </div>
          <p
            style={{
              margin: "3px 0 0 0",
              fontSize: "0.78rem",
              color: "var(--text-secondary)",
              lineHeight: 1.4,
            }}
          >
            Aktifkan agar {studentName ? `${studentName} ` : ""}otomatis mendapat ringkasan
            pemberitahuan setiap jam 7 pagi jika ada nilai baru dari guru.
          </p>
          {ownedByOtherStudent && (
            <div
              style={{
                marginTop: "6px",
                fontSize: "0.76rem",
                fontWeight: "700",
                color: "#b45309",
                backgroundColor: "rgba(245, 158, 11, 0.12)",
                border: "1px solid rgba(245, 158, 11, 0.3)",
                borderRadius: "6px",
                padding: "4px 8px",
                display: "inline-block",
              }}
            >
              ⚠️ Perangkat ini sebelumnya terhubung ke akun siswa lain. Klik Aktifkan untuk
              memindahkan notifikasi ke akun ini.
            </div>
          )}
          {statusMessage && (
            <div
              style={{
                marginTop: "6px",
                fontSize: "0.78rem",
                fontWeight: "600",
                color: statusMessage.startsWith("✅") ? "var(--success)" : "var(--danger)",
              }}
            >
              {statusMessage}
            </div>
          )}
        </div>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: "8px", flexShrink: 0 }}>
        <button
          type="button"
          onClick={handleDismiss}
          style={{
            background: "none",
            border: "none",
            fontSize: "0.8rem",
            color: "var(--text-muted)",
            cursor: "pointer",
            padding: "6px 10px",
          }}
        >
          Nanti Saja
        </button>
        <button
          type="button"
          onClick={handleSubscribe}
          disabled={loading}
          className="btn btn-primary"
          style={{
            padding: "8px 16px",
            fontSize: "0.84rem",
            fontWeight: "700",
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            borderRadius: "8px",
          }}
        >
          {loading ? "Mengaktifkan..." : "🔔 Aktifkan Notifikasi"}
        </button>
      </div>
    </div>
  );
}

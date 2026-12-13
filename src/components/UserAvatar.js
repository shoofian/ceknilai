"use client";
/* eslint-disable @next/next/no-img-element */

import { useState } from "react";
import { getAvatarInitials, getAvatarPalette } from "@/lib/avatarHelpers";

export default function UserAvatar({
  src = null,
  name = "",
  size = 36,
  rounded = "full",
  masked = false,
  border = null,
  title = "",
  style = {},
  onClick = null,
}) {
  const [erroredSrc, setErroredSrc] = useState(null);

  const canShowImage = Boolean(src) && !masked && erroredSrc !== src;
  const borderRadius =
    rounded === "full" ? "50%" : rounded === "md" ? "10px" : "6px";
  const palette = getAvatarPalette(masked ? "masked" : name || "ceknilai");
  const initials = masked ? "••" : getAvatarInitials(name);
  const fontSize = Math.max(10, Math.round(Number(size || 36) * 0.37));

  return (
    <span
      title={title || (masked ? "Disamarkan" : name || "")}
      onClick={onClick}
      style={{
        width: `${size}px`,
        height: `${size}px`,
        borderRadius,
        overflow: "hidden",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
        background: canShowImage ? "var(--bg-secondary)" : palette.bg,
        color: palette.text,
        fontWeight: "800",
        fontSize: `${fontSize}px`,
        letterSpacing: "-0.02em",
        lineHeight: 1,
        userSelect: "none",
        border: border || "1px solid rgba(148, 163, 184, 0.25)",
        cursor: onClick ? "pointer" : undefined,
        ...style,
      }}
    >
      {canShowImage ? (
        <img
          src={src}
          alt={masked ? "Avatar disamarkan" : name || "Foto Profil"}
          loading="lazy"
          decoding="async"
          onError={() => setErroredSrc(src)}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            display: "block",
          }}
        />
      ) : (
        <span>{initials}</span>
      )}
    </span>
  );
}

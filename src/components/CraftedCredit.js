import React from "react";

export default function CraftedCredit({ size = "0.85rem", style = {} }) {
  return (
    <span
      className="crafted-nial-wrap"
      style={{ fontSize: size, ...style }}
    >
      <span>Crafted by</span>
      <span className="crafted-nial-brand">NIAL</span>
      <span className="crafted-nial-sparkle" aria-hidden="true">✦</span>
    </span>
  );
}

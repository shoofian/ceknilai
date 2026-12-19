"use client";

export function ContextualHelpToggle({
  isOpen,
  onToggle,
  label = "Panduan",
  openLabel = "Tutup Panduan",
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={Boolean(isOpen)}
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        gap: "6px",
        minHeight: "34px",
        padding: "5px 12px",
        borderRadius: "999px",
        fontSize: "0.76rem",
        fontWeight: "700",
        cursor: "pointer",
        whiteSpace: "nowrap",
        fontFamily: "inherit",
        transition: "all 0.15s ease",
        border: isOpen
          ? "1px solid var(--primary)"
          : "1px solid var(--border-color)",
        backgroundColor: isOpen
          ? "var(--primary-glow)"
          : "var(--bg-secondary)",
        color: isOpen ? "var(--primary)" : "var(--text-secondary)",
      }}
    >
      <span aria-hidden="true">{isOpen ? "✕" : "❓"}</span>
      <span>{isOpen ? openLabel : label}</span>
    </button>
  );
}

export function ContextualHelpPanel({
  isOpen,
  title = "Panduan Cepat",
  flowSummary = "",
  steps = [],
  tip = "",
  onClose,
  actionSlot = null,
}) {
  if (!isOpen) return null;

  return (
    <div
      className="glass-card animate-fade-in"
      role="region"
      aria-label={title}
      style={{
        padding: "16px 18px",
        borderLeft: "4px solid var(--primary)",
        backgroundColor: "var(--bg-secondary)",
        display: "flex",
        flexDirection: "column",
        gap: "12px",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "10px",
          flexWrap: "wrap",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "8px",
            minWidth: 0,
            flex: "1 1 200px",
          }}
        >
          <span aria-hidden="true" style={{ fontSize: "1.05rem" }}>
            💡
          </span>
          <h4
            style={{
              margin: 0,
              fontSize: "0.95rem",
              fontWeight: "800",
              color: "var(--text-primary)",
            }}
          >
            {title}
          </h4>
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "8px",
            flexWrap: "wrap",
          }}
        >
          {actionSlot}
          {typeof onClose === "function" && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup panduan"
              style={{
                background: "var(--bg-tertiary)",
                border: "1px solid var(--border-color)",
                borderRadius: "8px",
                width: "30px",
                height: "30px",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
                color: "var(--text-secondary)",
                fontSize: "0.85rem",
                fontWeight: "700",
              }}
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {flowSummary && (
        <div
          style={{
            padding: "9px 12px",
            borderRadius: "var(--radius-sm)",
            backgroundColor: "var(--primary-glow)",
            border: "1px solid rgba(59, 130, 246, 0.2)",
            fontSize: "0.8rem",
            color: "var(--text-primary)",
            lineHeight: 1.5,
          }}
        >
          <strong style={{ color: "var(--primary)" }}>Alur data: </strong>
          {flowSummary}
        </div>
      )}

      {Array.isArray(steps) && steps.length > 0 && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
            gap: "10px",
          }}
        >
          {steps.map((step, idx) => (
            <div
              key={`${step.title}-${idx}`}
              style={{
                display: "flex",
                gap: "10px",
                alignItems: "flex-start",
                padding: "10px 12px",
                borderRadius: "var(--radius-sm)",
                backgroundColor: "var(--bg-tertiary)",
                border: "1px solid var(--border-color)",
              }}
            >
              <span
                style={{
                  width: "22px",
                  height: "22px",
                  borderRadius: "50%",
                  backgroundColor: "var(--primary)",
                  color: "#ffffff",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: "0.74rem",
                  fontWeight: "800",
                  flexShrink: 0,
                  marginTop: "1px",
                }}
              >
                {idx + 1}
              </span>
              <div style={{ minWidth: 0 }}>
                <div
                  style={{
                    fontSize: "0.82rem",
                    fontWeight: "700",
                    color: "var(--text-primary)",
                    lineHeight: 1.35,
                  }}
                >
                  {step.title}
                </div>
                <div
                  style={{
                    fontSize: "0.76rem",
                    color: "var(--text-secondary)",
                    marginTop: "3px",
                    lineHeight: 1.45,
                  }}
                >
                  {step.desc}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {tip && (
        <div
          style={{
            fontSize: "0.77rem",
            color: "var(--text-secondary)",
            lineHeight: 1.5,
            paddingTop: "2px",
          }}
        >
          <strong>💡 Tips: </strong>
          {tip}
        </div>
      )}
    </div>
  );
}

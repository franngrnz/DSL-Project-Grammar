import { useState, useRef, useCallback } from "react";
import Editor from "@monaco-editor/react";

// ─── PromoScript Monarch Language Definition ──────────────────────────────────
const PROMOSCRIPT_LANGUAGE_ID = "promoscript";
const DSL_API_URL = import.meta.env.VITE_DSL_API_URL || "http://127.0.0.1:5000";

const MONARCH_TOKENS = {
  keywords: [
    "create", "with", "id", "and", "Apply", "discount", "type",
    "value", "active", "valid", "from", "to", "recurrence", "for", "product",
    "Calendar", "campaign", "start", "end",
  ],
  discountTypes: ["percentage", "fixed"],
  recurrenceTypes: ["daily", "weekly", "monthly"],
  booleans: ["true", "false"],

  tokenizer: {
    root: [
      // Strings
      [/"([^"\\]|\\.)*"/, "string"],
      // Numbers (INT / STRICTFLOAT)
      [/\b\d+\.\d+\b/, "number.float"],
      [/\b\d+\b/, "number"],
      // Date pattern: dd MonthName yyyy
      [/\b\d{1,2}\s+[A-Za-z]+\s+\d{4}\b/, "regexp"],
      // Keywords, types, booleans
      [/\b(create|Calendar|campaign|with|id|and|Apply|discount|type|value|active|valid|from|to|recurrence|for|product|start|end)\b/, "keyword"],
      [/\b(percentage|fixed)\b/, "type"],
      [/\b(daily|weekly|monthly)\b/, "type.identifier"],
      [/\b(true|false)\b/, "keyword.control"],
      // Operators & punctuation
      [/[=:,]/, "delimiter"],
      // Whitespace
      [/\s+/, "white"],
    ],
  },
};

const PROMOSCRIPT_THEME = {
  base: "vs-dark",
  inherit: true,
  rules: [
    { token: "keyword", foreground: "7DD3FC", fontStyle: "bold" },        // sky-300
    { token: "string", foreground: "86EFAC" },                             // green-300
    { token: "number", foreground: "FCA5A5" },                             // red-300
    { token: "number.float", foreground: "FDBA74" },                       // orange-300
    { token: "type", foreground: "C4B5FD" },                               // violet-300
    { token: "type.identifier", foreground: "A5F3FC" },                    // cyan-200
    { token: "keyword.control", foreground: "F9A8D4" },                    // pink-300
    { token: "regexp", foreground: "FDE68A" },                             // amber-200
    { token: "delimiter", foreground: "94A3B8" },                          // slate-400
  ],
  colors: {
    "editor.background": "#0B1120",
    "editor.foreground": "#E2E8F0",
    "editorLineNumber.foreground": "#334155",
    "editorLineNumber.activeForeground": "#7DD3FC",
    "editor.selectionBackground": "#1E3A5F",
    "editor.lineHighlightBackground": "#111827",
    "editorCursor.foreground": "#7DD3FC",
    "editorBracketMatch.background": "#1E3A5F",
    "editorBracketMatch.border": "#7DD3FC",
  },
};

const AUTOCOMPLETE_SUGGESTIONS = [
  { label: "create Calendar", kind: 14, insertText: 'create Calendar with id ${1:1} and year ${2:2025}', detail: "Create a new Calendar" },
  { label: "create campaign", kind: 14, insertText: 'create campaign "${1:Name}" with id ${2:1}', detail: "Create a campaign" },
  { label: "Apply discount", kind: 14, insertText: `Apply discount with id \${1:1} type = \${2:percentage} value = \${3:10.0} active = \${4:true}\n  valid from start = \${5:1 January 2025} to end = \${6:31 January 2025}\n  for product \${7:"SKU-001"}`, detail: "Full discount block" },
  { label: "percentage", kind: 12, insertText: "percentage", detail: "DiscountType: percentage" },
  { label: "fixed", kind: 12, insertText: "fixed", detail: "DiscountType: fixed amount" },
  { label: "daily", kind: 12, insertText: "daily", detail: "RecurrenceType: daily" },
  { label: "weekly", kind: 12, insertText: "weekly", detail: "RecurrenceType: weekly" },
  { label: "monthly", kind: 12, insertText: "monthly", detail: "RecurrenceType: monthly" },
  { label: "recurrence", kind: 14, insertText: "recurrence : ${1:weekly}", detail: "Add recurrence rule" },
  { label: "valid from", kind: 14, insertText: "valid from start = ${1:1 May 2025} to end = ${2:31 May 2025}", detail: "Validity period" },
  { label: "for product", kind: 14, insertText: 'for product "${1:SKU-001}"', detail: "Product reference" },
  ...["create","with","id","and","Apply","discount","type","value","active","valid","from","to","recurrence","for","product","Calendar","campaign","start","end","true","false"].map(kw => ({
    label: kw, kind: 17, insertText: kw, detail: "PromoScript keyword"
  })),
];



// Live Preview Components rely on backend payload from /run-dsl.
function DiscountCard({ d, index }) {
  const typeColor = d.type === "percentage" ? "#86EFAC" : "#FCA5A5";
  const typeIcon = d.type === "percentage" ? "%" : "$";
  return (
    <div style={{
      background: "rgba(15,23,42,0.7)", border: "1px solid rgba(125,211,252,0.15)",
      borderRadius: 8, padding: "10px 14px", marginBottom: 8,
      borderLeft: `3px solid ${typeColor}`,
    }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
        <span style={{ color: "#94A3B8", fontSize: 11, fontFamily: "monospace" }}>DISCOUNT #{d.id}</span>
        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <span style={{
            background: d.active ? "rgba(134,239,172,0.15)" : "rgba(248,113,113,0.15)",
            color: d.active ? "#86EFAC" : "#F87171",
            borderRadius: 4, padding: "2px 7px", fontSize: 10, fontWeight: 700,
          }}>{d.active ? "● ACTIVE" : "○ INACTIVE"}</span>
        </div>
      </div>
      <div style={{ display: "flex", gap: 10, alignItems: "baseline", marginBottom: 6 }}>
        <span style={{ color: typeColor, fontSize: 22, fontWeight: 800, fontFamily: "monospace" }}>
          {d.type === "percentage" ? `${d.value}%` : `$${d.value}`}
        </span>
        <span style={{ color: "#64748B", fontSize: 11 }}>{d.type} discount</span>
      </div>
      {d.vigencia && (
        <div style={{ color: "#FDE68A", fontSize: 11, marginBottom: 4, fontFamily: "monospace" }}>
          📅 {d.vigencia.start} → {d.vigencia.end}
          {d.vigencia.recurrence && (
            <span style={{ marginLeft: 8, color: "#A5F3FC", background: "rgba(165,243,252,0.1)", borderRadius: 3, padding: "1px 5px" }}>
              ↻ {d.vigencia.recurrence}
            </span>
          )}
        </div>
      )}
      {d.products.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 4 }}>
          {d.products.map((p, i) => (
            <span key={i} style={{
              background: "rgba(196,181,253,0.12)", color: "#C4B5FD",
              borderRadius: 3, padding: "2px 6px", fontSize: 10, fontFamily: "monospace",
            }}>{p}</span>
          ))}
        </div>
      )}
    </div>
  );
}

function LivePreview({ backendErrors = [], backendPreview = null }) {
  const result = backendPreview || { calendars: [] };
  const hasContent = (result.calendars || []).length > 0;
  const totalCampaigns =
    backendPreview?.totals?.campaigns ??
    (result.calendars || []).reduce((a, c) => a + c.campaigns.length, 0);
  const totalDiscounts =
    backendPreview?.totals?.discounts ??
    (result.calendars || []).reduce((a, c) => a + c.campaigns.reduce((b, p) => b + p.discounts.length, 0), 0);

  return (
    <div style={{ height: "100%", overflow: "auto", padding: "0 4px" }}>
      {/* Stats Row */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, marginBottom: 16 }}>
        {[
          { label: "Calendars", value: result.calendars.length, color: "#7DD3FC" },
          { label: "Campaigns", value: totalCampaigns, color: "#86EFAC" },
          { label: "Discounts", value: totalDiscounts, color: "#FDBA74" },
        ].map(s => (
          <div key={s.label} style={{
            background: "rgba(15,23,42,0.8)", borderRadius: 8, padding: "10px 8px",
            border: `1px solid ${s.color}20`, textAlign: "center",
          }}>
            <div style={{ color: s.color, fontSize: 22, fontWeight: 800, fontFamily: "monospace" }}>{s.value}</div>
            <div style={{ color: "#64748B", fontSize: 10, marginTop: 2, letterSpacing: 1 }}>{s.label.toUpperCase()}</div>
          </div>
        ))}
      </div>

      {/* Errors */}
      {backendErrors.length > 0 && (
        <div style={{ marginBottom: 14 }}>
          <div style={{ color: "#F87171", fontSize: 11, fontWeight: 700, marginBottom: 6, letterSpacing: 1 }}>
            ⚠ {backendErrors.length} VALIDATION ISSUE{backendErrors.length > 1 ? "S" : ""}
          </div>
          {backendErrors.map((e, i) => (
            <div key={i} style={{
              background: "rgba(248,113,113,0.08)", border: "1px solid rgba(248,113,113,0.2)",
              borderRadius: 6, padding: "8px 10px", marginBottom: 6,
              fontFamily: "monospace",
            }}>
              <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginBottom: e.fix ? 5 : 0 }}>
                <span style={{
                  color: "#F87171", fontSize: 10, fontWeight: 700, flexShrink: 0,
                  background: "rgba(248,113,113,0.15)", borderRadius: 3, padding: "1px 6px",
                }}>Line {e.line}</span>
                <span style={{ color: "#FCA5A5", fontSize: 11 }}>{e.message}</span>
              </div>
              {e.fix && (
                <div style={{
                  marginTop: 5, padding: "5px 8px",
                  background: "rgba(253,186,116,0.07)", borderRadius: 4,
                  borderLeft: "2px solid rgba(253,186,116,0.4)",
                }}>
                  <div style={{ color: "#94A3B8", fontSize: 9, letterSpacing: 1, marginBottom: 3 }}>💡 EXPECTED SYNTAX</div>
                  <code style={{ color: "#FDE68A", fontSize: 10, whiteSpace: "pre-wrap" }}>{e.fix}</code>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Calendar Trees */}
      {hasContent ? (result.calendars || []).map((cal, ci) => (
        <div key={ci} style={{ marginBottom: 16 }}>
          <div style={{
            display: "flex", alignItems: "center", gap: 10, marginBottom: 10,
            padding: "8px 12px", background: "rgba(125,211,252,0.08)",
            borderRadius: 8, border: "1px solid rgba(125,211,252,0.2)",
          }}>
            <span style={{ fontSize: 18 }}>📆</span>
            <div>
              <div style={{ color: "#7DD3FC", fontWeight: 700, fontSize: 13 }}>Calendar #{cal.id}</div>
              <div style={{ color: "#64748B", fontSize: 10 }}>Year {cal.year}</div>
            </div>
          </div>

          {cal.campaigns.map((camp, pi) => (
            <div key={pi} style={{ marginLeft: 8, marginBottom: 10 }}>
              <div style={{
                display: "flex", alignItems: "center", gap: 8, marginBottom: 8,
                padding: "6px 10px", background: "rgba(134,239,172,0.06)",
                borderRadius: 6, border: "1px solid rgba(134,239,172,0.15)",
              }}>
                <span style={{ fontSize: 14 }}>🎯</span>
                <div>
                  <div style={{ color: "#86EFAC", fontWeight: 600, fontSize: 12 }}>{camp.name}</div>
                  <div style={{ color: "#64748B", fontSize: 10 }}>ID #{camp.id} · {camp.discounts.length} discount{camp.discounts.length !== 1 ? "s" : ""}</div>
                </div>
              </div>
              <div style={{ marginLeft: 12 }}>
                {camp.discounts.map((d, di) => <DiscountCard key={di} d={d} index={di} />)}
              </div>
            </div>
          ))}
        </div>
      )) : (
        <div style={{
          textAlign: "center", padding: "40px 20px",
          color: "#334155", fontSize: 13,
        }}>
          <div style={{ fontSize: 32, marginBottom: 12, opacity: 0.4 }}>📝</div>
          Start typing to see your<br />campaign structure here
        </div>
      )}
    </div>
  );
}

// ─── Main IDE Component ───────────────────────────────────────────────────────
export default function PromoScriptIDE() {
  const [code, setCode] = useState("");
  const [validationResult, setValidationResult] = useState(null);
  const [isValidating, setIsValidating] = useState(false);
  const monacoRef = useRef(null);
  const editorRef = useRef(null);

  const handleEditorWillMount = useCallback((monaco) => {
    monacoRef.current = monaco;

    // Register language
    if (!monaco.languages.getLanguages().find(l => l.id === PROMOSCRIPT_LANGUAGE_ID)) {
      monaco.languages.register({ id: PROMOSCRIPT_LANGUAGE_ID });
    }

    // Set tokens
    monaco.languages.setMonarchTokensProvider(PROMOSCRIPT_LANGUAGE_ID, MONARCH_TOKENS);

    // Register theme
    monaco.editor.defineTheme("promoscript-dark", PROMOSCRIPT_THEME);

    // Autocompletion
    monaco.languages.registerCompletionItemProvider(PROMOSCRIPT_LANGUAGE_ID, {
      triggerCharacters: [" ", "\n", "=", ":"],
      provideCompletionItems: (model, position) => {
        const word = model.getWordUntilPosition(position);
        const range = {
          startLineNumber: position.lineNumber,
          endLineNumber: position.lineNumber,
          startColumn: word.startColumn,
          endColumn: word.endColumn,
        };
        return {
          suggestions: AUTOCOMPLETE_SUGGESTIONS.map(s => ({
            ...s,
            insertTextRules: s.insertText?.includes("${") ? 4 : undefined,
            range,
          })),
        };
      },
    });
  }, []);

  const handleEditorDidMount = useCallback((editor) => {
    editorRef.current = editor;
    monacoRef.current?.editor.setTheme("promoscript-dark");
  }, []);

  const handleValidate = async () => {
    setIsValidating(true);
    setValidationResult(null);

    try {
      const response = await fetch(`${DSL_API_URL}/run-dsl`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });

      let payload = null;
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }

      if (!response.ok || !payload) {
        throw new Error("Backend DSL service returned an invalid response.");
      }

      const normalizedErrors = (payload.errors || []).map((error, index) => {
        if (typeof error === "string") {
          return { line: index + 1, message: error, fix: null };
        }
        return {
          line: error.line || index + 1,
          message: error.message || String(error),
          fix: error.fix || null,
        };
      });

      setValidationResult({
        success: !!payload.success,
        output: payload.output || "",
        preview: payload.preview || null,
        errors: normalizedErrors,
        timestamp: new Date().toLocaleTimeString(),
      });
    } catch (error) {
      setValidationResult({
        success: false,
        output: "",
        preview: null,
        errors: [{ line: 1, message: `Connection error: ${error.message}`, fix: null }],
        timestamp: new Date().toLocaleTimeString(),
      });
    } finally {
      setIsValidating(false);
    }
  };

  const handleReset = () => {
    setCode("");
    setValidationResult(null);
  };

  return (
    <div style={{
      height: "100vh", display: "flex", flexDirection: "column",
      background: "#070E1A", color: "#E2E8F0",
      fontFamily: "'DM Mono', 'Fira Code', monospace",
    }}>
      {/* ── Header ── */}
      <header style={{
        padding: "0 20px", height: 52, display: "flex", alignItems: "center",
        justifyContent: "space-between", flexShrink: 0,
        background: "rgba(11,17,32,0.95)", borderBottom: "1px solid rgba(125,211,252,0.1)",
        backdropFilter: "blur(10px)",
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{
            width: 28, height: 28, borderRadius: 6,
            background: "linear-gradient(135deg, #7DD3FC 0%, #6366F1 100%)",
            display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: 14, fontWeight: 800, color: "#0B1120",
          }}>P</div>
          <div>
            <span style={{ color: "#7DD3FC", fontWeight: 700, fontSize: 14 }}>PromoScript</span>
            <span style={{ color: "#334155", fontSize: 14 }}> IDE</span>
          </div>
          <div style={{
            fontSize: 10, color: "#334155", padding: "2px 8px",
            border: "1px solid #1E293B", borderRadius: 20, marginLeft: 4,
          }}>v1.0 · textX Grammar</div>
        </div>

        <div style={{ display: "flex", gap: 8 }}>
          <button onClick={handleReset} style={{
            background: "transparent", border: "1px solid #1E293B",
            color: "#64748B", borderRadius: 6, padding: "5px 14px",
            fontSize: 12, cursor: "pointer", transition: "all 0.15s",
          }}
            onMouseEnter={e => e.target.style.borderColor = "#334155"}
            onMouseLeave={e => e.target.style.borderColor = "#1E293B"}
          >↺ Reset</button>

          <button onClick={handleValidate} disabled={isValidating} style={{
            background: isValidating ? "#1E293B" : "linear-gradient(135deg, #1D4ED8 0%, #6366F1 100%)",
            border: "none", color: isValidating ? "#64748B" : "#E2E8F0",
            borderRadius: 6, padding: "5px 18px", fontSize: 12,
            cursor: isValidating ? "default" : "pointer",
            fontWeight: 600, letterSpacing: 0.5, transition: "opacity 0.15s",
          }}>
            {isValidating ? "Validating…" : "▶ Validate"}
          </button>
        </div>
      </header>

      {/* ── Validation Banner ── */}
      {validationResult && (
        <div style={{
          padding: "7px 20px", flexShrink: 0,
          background: validationResult.errors.length === 0
            ? "rgba(134,239,172,0.08)" : "rgba(248,113,113,0.08)",
          borderBottom: `1px solid ${validationResult.errors.length === 0 ? "rgba(134,239,172,0.2)" : "rgba(248,113,113,0.2)"}`,
          display: "flex", alignItems: "center", gap: 10, fontSize: 12,
        }}>
          <span style={{ fontSize: 14 }}>{validationResult.errors.length === 0 ? "✅" : "❌"}</span>
          <span style={{ color: validationResult.errors.length === 0 ? "#86EFAC" : "#F87171", fontWeight: 600 }}>
            {validationResult.errors.length === 0
              ? "Script is valid — no errors found"
              : `${validationResult.errors.length} error${validationResult.errors.length > 1 ? "s" : ""} detected`}
          </span>
          {validationResult.errors.length > 0 && (
            <span style={{ color: "#475569", fontSize: 11 }}>
              See details and fixes in the preview panel →
            </span>
          )}
          <span style={{ marginLeft: "auto", color: "#334155", fontSize: 10 }}>{validationResult.timestamp}</span>
        </div>
      )}

      {validationResult && validationResult.output && (
        <div style={{
          padding: "10px 20px",
          borderBottom: "1px solid rgba(125,211,252,0.15)",
          background: "rgba(125,211,252,0.05)",
          color: "#93C5FD",
          fontSize: 11,
          whiteSpace: "pre-wrap",
          maxHeight: 140,
          overflow: "auto",
          fontFamily: "monospace",
        }}>
          {validationResult.output}
        </div>
      )}

      {/* ── Column Labels ── */}
      <div style={{
        display: "grid", gridTemplateColumns: "1fr 1fr",
        padding: "0 20px", height: 28, flexShrink: 0,
        alignItems: "center", borderBottom: "1px solid #0F172A",
        background: "#080E1C",
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <div style={{ width: 6, height: 6, borderRadius: "50%", background: "#7DD3FC" }} />
          <span style={{ color: "#334155", fontSize: 10, letterSpacing: 1.5 }}>EDITOR</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6, paddingLeft: 20, borderLeft: "1px solid #0F172A" }}>
          <div style={{ width: 6, height: 6, borderRadius: "50%", background: "#86EFAC" }} />
          <span style={{ color: "#334155", fontSize: 10, letterSpacing: 1.5 }}>LIVE PREVIEW</span>
        </div>
      </div>

      {/* ── Split Pane ── */}
      <div style={{ flex: 1, display: "grid", gridTemplateColumns: "1fr 1fr", overflow: "hidden" }}>
        {/* Editor */}
        <div style={{ overflow: "hidden", borderRight: "1px solid rgba(125,211,252,0.08)" }}>
          <Editor
            height="100%"
            language={PROMOSCRIPT_LANGUAGE_ID}
            value={code}
            onChange={v => setCode(v ?? "")}
            beforeMount={handleEditorWillMount}
            onMount={handleEditorDidMount}
            options={{
              theme: "promoscript-dark",
              fontSize: 13.5,
              fontFamily: "'Fira Code', 'Cascadia Code', 'JetBrains Mono', monospace",
              fontLigatures: true,
              lineHeight: 22,
              minimap: { enabled: false },
              scrollBeyondLastLine: false,
              padding: { top: 16, bottom: 16 },
              overviewRulerLanes: 0,
              renderLineHighlight: "line",
              wordWrap: "on",
              suggest: { showKeywords: true, showSnippets: true },
              quickSuggestions: { other: true, comments: false, strings: false },
              tabSize: 2,
              insertSpaces: true,
              formatOnType: false,
              bracketPairColorization: { enabled: true },
            }}
          />
        </div>

        {/* Live Preview */}
        <div style={{
          overflow: "auto", padding: "16px 16px",
          background: "#080E1C",
        }}>
          <LivePreview
            backendErrors={validationResult?.errors || []}
            backendPreview={validationResult?.preview || null}
          />
        </div>
      </div>

      {/* ── Status Bar ── */}
      <div style={{
        height: 24, padding: "0 16px", flexShrink: 0,
        background: "#050A12", borderTop: "1px solid #0F172A",
        display: "flex", alignItems: "center", gap: 16, fontSize: 10, color: "#1E293B",
      }}>
        <span>PromoScript DSL</span>
        <span>·</span>
        <span>textX Grammar</span>
        <span>·</span>
        <span>{code.split("\n").length} lines</span>
        <span style={{ marginLeft: "auto" }}>Monaco Editor · Monarch Tokenizer</span>
      </div>
    </div>
  );
}




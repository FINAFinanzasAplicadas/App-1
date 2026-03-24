import { useState } from 'react';
import { jsPDF } from 'jspdf';

// ── Constants ────────────────────────────────────────────────────────────────

const SECCIONES = [
  { id: 'macro',    label: 'Macro',       emoji: '🌍' },
  { id: 'metales',  label: 'Metales',     emoji: '🥇' },
  { id: 'cripto',   label: 'Cripto',      emoji: '₿'  },
  { id: 'energia',  label: 'Energía',     emoji: '⚡' },
  { id: 'acciones', label: 'Acciones',    emoji: '📈' },
  { id: 'largo',    label: 'Largo Plazo', emoji: '🔭' },
];

const SESGO_CFG = {
  alcista: { label: 'ALCISTA', color: '#16a34a', bg: '#dcfce7', icon: '▲' },
  bajista: { label: 'BAJISTA', color: '#dc2626', bg: '#fee2e2', icon: '▼' },
  neutral: { label: 'NEUTRAL', color: '#d97706', bg: '#fef3c7', icon: '◆' },
};

const COIN_LABELS = {
  bitcoin:     { name: 'Bitcoin',    symbol: 'BTC'  },
  ethereum:    { name: 'Ethereum',   symbol: 'ETH'  },
  solana:      { name: 'Solana',     symbol: 'SOL'  },
  binancecoin: { name: 'BNB',        symbol: 'BNB'  },
  'pax-gold':  { name: 'Oro (PAXG)', symbol: 'PAXG' },
};

// ── API helpers ──────────────────────────────────────────────────────────────

async function fetchPrices() {
  const ids = Object.keys(COIN_LABELS).join(',');
  const url =
    `https://api.coingecko.com/api/v3/simple/price?ids=${ids}` +
    `&vs_currencies=usd&include_24hr_change=true`;
  const res = await fetch(url);
  if (!res.ok) throw new Error('Error al obtener precios de CoinGecko');
  return res.json();
}

async function callClaude(priceData) {
  const apiKey = import.meta.env.VITE_ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error('Falta VITE_ANTHROPIC_API_KEY en el archivo .env');

  const fecha = new Date().toLocaleDateString('es-ES', { dateStyle: 'long' });
  const preciosTexto = Object.entries(priceData)
    .map(([id, d]) => {
      const label = COIN_LABELS[id]?.name ?? id;
      const cambio =
        d.usd_24h_change != null
          ? ` (${d.usd_24h_change >= 0 ? '+' : ''}${d.usd_24h_change.toFixed(2)}% 24h)`
          : '';
      return `• ${label}: $${d.usd?.toLocaleString('en-US')}${cambio}`;
    })
    .join('\n');

  const prompt =
    `Eres FINA, un analista de inteligencia de mercados financieros. Hoy es ${fecha}.\n\n` +
    `Datos de precios actuales (USD):\n${preciosTexto}\n\n` +
    `Genera un informe de inteligencia de mercado en español. ` +
    `Responde SOLO con un objeto JSON válido (sin markdown, sin texto extra) con esta estructura exacta:\n` +
    `{\n` +
    `  "macro":    { "titulo": string, "analisis": string, "puntos_clave": string[] },\n` +
    `  "metales":  { "titulo": string, "analisis": string, "puntos_clave": string[] },\n` +
    `  "cripto":   { "titulo": string, "analisis": string, "puntos_clave": string[] },\n` +
    `  "energia":  { "titulo": string, "analisis": string, "puntos_clave": string[] },\n` +
    `  "acciones": { "titulo": string, "analisis": string, "puntos_clave": string[] },\n` +
    `  "largo":    { "titulo": string, "analisis": string, "puntos_clave": string[] },\n` +
    `  "sesgo_global": "alcista" | "bajista" | "neutral"\n` +
    `}\n\n` +
    `Cada "analisis" debe tener 2-3 párrafos bien desarrollados. ` +
    `"puntos_clave" debe tener exactamente 3 puntos breves.`;

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-allow-browser': 'true',
    },
    body: JSON.stringify({
      model: 'claude-opus-4-6',
      max_tokens: 4096,
      messages: [{ role: 'user', content: prompt }],
    }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error?.message ?? `Error ${res.status} de la API de Anthropic`);
  }

  const result = await res.json();
  const text = result.content?.[0]?.text ?? '';
  try {
    return JSON.parse(text);
  } catch {
    const match = text.match(/\{[\s\S]*\}/);
    if (match) return JSON.parse(match[0]);
    throw new Error('La respuesta de Claude no es JSON válido');
  }
}

// ── PDF generator ────────────────────────────────────────────────────────────

function generateReport(prices, analysis) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const W = 210;
  const margin = 20;
  const contentW = W - margin * 2;
  let y = margin;

  const checkY = (needed = 10) => {
    if (y + needed > 280) { doc.addPage(); y = margin; }
  };

  // Header bar
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, W, 30, 'F');
  doc.setTextColor(212, 175, 55);
  doc.setFontSize(22);
  doc.setFont('helvetica', 'bold');
  doc.text('FINA', margin, 20);
  doc.setFontSize(11);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(255, 255, 255);
  doc.text('Market Intelligence Report', margin + 23, 20);
  doc.text(
    new Date().toLocaleDateString('es-ES', { dateStyle: 'long' }),
    W - margin,
    20,
    { align: 'right' },
  );
  y = 40;

  // Global bias
  const sesgoCfg = SESGO_CFG[analysis.sesgo_global] ?? SESGO_CFG.neutral;
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(0, 0, 0);
  doc.text(`Sesgo Global: ${sesgoCfg.label}`, margin, y);
  y += 12;

  // Prices
  doc.setFontSize(13);
  doc.text('Precios de Mercado', margin, y);
  y += 8;
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  Object.entries(prices).forEach(([id, d]) => {
    checkY(7);
    const name = COIN_LABELS[id]?.name ?? id;
    const price = `$${d.usd?.toLocaleString('en-US')}`;
    const ch = d.usd_24h_change;
    const changeStr = ch != null ? `${ch >= 0 ? '+' : ''}${ch.toFixed(2)}%` : '';
    doc.setTextColor(0, 0, 0);
    doc.text(name, margin, y);
    doc.text(price, margin + 80, y, { align: 'right' });
    if (changeStr) {
      doc.setTextColor(ch >= 0 ? 22 : 220, ch >= 0 ? 163 : 38, ch >= 0 ? 74 : 38);
      doc.text(changeStr, margin + 84, y);
    }
    y += 6;
  });
  y += 6;

  // Analysis sections
  SECCIONES.forEach((sec) => {
    const data = analysis[sec.id];
    if (!data) return;
    checkY(20);

    doc.setFontSize(13);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(`${sec.emoji}  ${data.titulo}`, margin, y);
    y += 8;

    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(60, 60, 60);
    const lines = doc.splitTextToSize(data.analisis, contentW);
    lines.forEach((line) => { checkY(6); doc.text(line, margin, y); y += 5.5; });
    y += 4;

    if (data.puntos_clave?.length) {
      checkY(6);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(0, 0, 0);
      doc.text('Puntos clave:', margin, y);
      y += 5;
      doc.setFont('helvetica', 'normal');
      data.puntos_clave.forEach((p) => {
        const pts = doc.splitTextToSize(`• ${p}`, contentW - 5);
        pts.forEach((l) => { checkY(6); doc.text(l, margin + 4, y); y += 5.5; });
      });
    }
    y += 8;
  });

  doc.save('FINA_Report.pdf');
}

// ── Styles ───────────────────────────────────────────────────────────────────

const S = {
  app: {
    minHeight: '100vh',
    background: '#f1f5f9',
    fontFamily: 'system-ui, -apple-system, sans-serif',
  },
  header: {
    background: '#0f172a',
    color: '#fff',
    padding: '0 24px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 64,
  },
  logoText: {
    color: '#d4af37',
    fontWeight: 800,
    fontSize: 22,
    letterSpacing: 2,
  },
  logoSub: { color: '#94a3b8', fontSize: 12, marginTop: 2 },
  btn: {
    background: '#d4af37',
    color: '#0f172a',
    border: 'none',
    padding: '10px 22px',
    borderRadius: 8,
    fontWeight: 700,
    fontSize: 14,
    cursor: 'pointer',
  },
  btnDisabled: { opacity: 0.5, cursor: 'not-allowed' },
  main: { maxWidth: 1100, margin: '0 auto', padding: '24px 16px' },
  progressBox: {
    background: '#fff',
    borderRadius: 8,
    padding: '16px 20px',
    marginBottom: 20,
    boxShadow: '0 1px 4px rgba(0,0,0,.08)',
  },
  progressMsg: { fontSize: 13, color: '#475569', marginBottom: 8 },
  progressTrack: {
    background: '#e2e8f0',
    borderRadius: 4,
    height: 8,
    overflow: 'hidden',
  },
  progressFill: {
    background: '#d4af37',
    height: '100%',
    borderRadius: 4,
    transition: 'width .5s',
  },
  error: {
    background: '#fee2e2',
    color: '#991b1b',
    padding: '14px 20px',
    borderRadius: 8,
    marginBottom: 20,
    fontWeight: 500,
  },
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))',
    gap: 12,
    marginBottom: 24,
  },
  card: {
    background: '#fff',
    borderRadius: 10,
    padding: '14px 16px',
    boxShadow: '0 1px 4px rgba(0,0,0,.08)',
  },
  cardSymbol: {
    fontSize: 11,
    color: '#64748b',
    fontWeight: 600,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  cardPrice: { fontSize: 18, fontWeight: 700, color: '#0f172a', margin: '4px 0' },
  cardChange: { fontSize: 12, fontWeight: 600 },
  sesgoBadge: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    padding: '6px 14px',
    borderRadius: 20,
    fontWeight: 700,
    fontSize: 13,
    marginBottom: 16,
  },
  tabs: { display: 'flex', gap: 6, marginBottom: 16, flexWrap: 'wrap' },
  tab: {
    padding: '7px 14px',
    borderRadius: 20,
    border: '1px solid #e2e8f0',
    background: '#fff',
    cursor: 'pointer',
    fontSize: 13,
    fontWeight: 500,
    color: '#475569',
  },
  tabActive: {
    background: '#0f172a',
    color: '#fff',
    border: '1px solid #0f172a',
  },
  panel: {
    background: '#fff',
    borderRadius: 10,
    padding: '24px',
    boxShadow: '0 1px 4px rgba(0,0,0,.08)',
    marginBottom: 16,
  },
  panelTitle: { fontSize: 18, fontWeight: 700, color: '#0f172a', marginBottom: 12 },
  analisis: { color: '#374151', lineHeight: 1.7, whiteSpace: 'pre-wrap', marginBottom: 16 },
  kpTitle: { fontWeight: 700, fontSize: 13, color: '#0f172a', marginBottom: 8 },
  kpList: { listStyle: 'none', padding: 0, margin: 0 },
  kpItem: {
    padding: '6px 0',
    borderBottom: '1px solid #f1f5f9',
    fontSize: 13,
    color: '#374151',
    display: 'flex',
    alignItems: 'flex-start',
    gap: 8,
  },
  downloadBtn: {
    background: '#0f172a',
    color: '#fff',
    border: 'none',
    padding: '10px 22px',
    borderRadius: 8,
    fontWeight: 600,
    fontSize: 14,
    cursor: 'pointer',
  },
  idle: { textAlign: 'center', padding: '60px 20px', color: '#64748b' },
  idleIcon: { fontSize: 48, marginBottom: 16 },
  idleTitle: { fontSize: 20, fontWeight: 600, color: '#0f172a', marginBottom: 8 },
};

// ── Component ────────────────────────────────────────────────────────────────

export default function FINAApp() {
  const [stage, setStage] = useState('idle'); // idle | running | done | error
  const [progress, setProgress] = useState(0);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [prices, setPrices] = useState(null);
  const [analysis, setAnalysis] = useState(null);
  const [activeTab, setActiveTab] = useState('macro');

  const running = stage === 'running';

  async function handleGenerate() {
    setStage('running');
    setProgress(0);
    setErrorMsg('');
    try {
      setStatusMsg('Obteniendo precios de mercado…');
      setProgress(15);
      const p = await fetchPrices();
      setPrices(p);
      setProgress(35);
      setStatusMsg('Analizando mercados con Claude IA…');
      const a = await callClaude(p);
      setAnalysis(a);
      setProgress(100);
      setStatusMsg('¡Análisis completado!');
      setStage('done');
    } catch (e) {
      setErrorMsg(e.message ?? 'Error desconocido');
      setStage('error');
    }
  }

  const sesgoCfg = analysis ? (SESGO_CFG[analysis.sesgo_global] ?? SESGO_CFG.neutral) : null;
  const activeData = analysis?.[activeTab];

  return (
    <div style={S.app}>
      {/* ── Header ── */}
      <header style={S.header}>
        <div>
          <div style={S.logoText}>FINA</div>
          <div style={S.logoSub}>Market Intelligence</div>
        </div>
        <button
          style={{ ...S.btn, ...(running ? S.btnDisabled : {}) }}
          onClick={handleGenerate}
          disabled={running}
        >
          {running ? '⏳ Analizando…' : '▶ Generar Informe'}
        </button>
      </header>

      <main style={S.main}>
        {/* ── Progress bar ── */}
        {running && (
          <div style={S.progressBox}>
            <div style={S.progressMsg}>{statusMsg}</div>
            <div style={S.progressTrack}>
              <div style={{ ...S.progressFill, width: `${progress}%` }} />
            </div>
          </div>
        )}

        {/* ── Error banner ── */}
        {stage === 'error' && (
          <div style={S.error}>⚠ {errorMsg}</div>
        )}

        {/* ── Price cards ── */}
        {prices && (
          <div style={S.grid}>
            {Object.entries(prices).map(([id, d]) => {
              const up = d.usd_24h_change >= 0;
              return (
                <div key={id} style={S.card}>
                  <div style={S.cardSymbol}>{COIN_LABELS[id]?.symbol ?? id}</div>
                  <div style={S.cardPrice}>${d.usd?.toLocaleString('en-US')}</div>
                  {d.usd_24h_change != null && (
                    <div style={{ ...S.cardChange, color: up ? '#16a34a' : '#dc2626' }}>
                      {up ? '▲' : '▼'} {Math.abs(d.usd_24h_change).toFixed(2)}%
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* ── Analysis ── */}
        {analysis && (
          <>
            {/* Global bias badge */}
            <div
              style={{
                ...S.sesgoBadge,
                background: sesgoCfg.bg,
                color: sesgoCfg.color,
              }}
            >
              {sesgoCfg.icon} Sesgo Global: {sesgoCfg.label}
            </div>

            {/* Section tabs */}
            <div style={S.tabs}>
              {SECCIONES.map((sec) => (
                <button
                  key={sec.id}
                  style={{ ...S.tab, ...(activeTab === sec.id ? S.tabActive : {}) }}
                  onClick={() => setActiveTab(sec.id)}
                >
                  {sec.emoji} {sec.label}
                </button>
              ))}
            </div>

            {/* Analysis panel */}
            {activeData && (
              <div style={S.panel}>
                <h2 style={S.panelTitle}>{activeData.titulo}</h2>
                <p style={S.analisis}>{activeData.analisis}</p>
                {activeData.puntos_clave?.length > 0 && (
                  <>
                    <div style={S.kpTitle}>Puntos clave</div>
                    <ul style={S.kpList}>
                      {activeData.puntos_clave.map((p, i) => (
                        <li key={i} style={S.kpItem}>
                          <span style={{ color: '#d4af37', fontWeight: 700 }}>◆</span>
                          {p}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            )}

            {/* Download PDF */}
            <button
              style={S.downloadBtn}
              onClick={() => generateReport(prices, analysis)}
            >
              ⬇ Descargar PDF
            </button>
          </>
        )}

        {/* ── Idle state ── */}
        {stage === 'idle' && (
          <div style={S.idle}>
            <div style={S.idleIcon}>📊</div>
            <div style={S.idleTitle}>FINA Market Intelligence</div>
            <p>
              Haz clic en <strong>Generar Informe</strong> para obtener un análisis
              completo de los mercados financieros con inteligencia artificial.
            </p>
          </div>
        )}
      </main>
    </div>
  );
}

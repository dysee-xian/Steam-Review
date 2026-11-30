import { useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { getAbsaSummary } from "../services/absaService";
import { analyzeAspects } from "../services/api";
import {
  chartAxis,
  chartCursorStyle,
  chartGridColor,
  chartTooltipStyle,
} from "../components/chartTheme";
import HeroBanner from "../components/ui/HeroBanner";

const numberFormatter = new Intl.NumberFormat("id-ID", {
  maximumFractionDigits: 2,
});

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function formatNumber(value) {
  return isFiniteNumber(value) ? numberFormatter.format(value) : "—";
}

function formatPercentage(value) {
  return isFiniteNumber(value)
    ? `${numberFormatter.format(value)}%`
    : "—";
}

function formatSentimentLabel(label) {
  if (label === "POSITIVE") return "Positif";
  if (label === "NEGATIVE") return "Negatif";
  return label ?? "—";
}

/* ─── Circular Progress ─────────────────────────────────────── */

function CircularProgress({ percentage, color, trackColor, size = 120, stroke = 10, label, description }) {
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const pct = isFiniteNumber(percentage) ? Math.min(Math.max(percentage, 0), 100) : 0;
  const offset = circumference - (pct / 100) * circumference;

  return (
    <article className="absa-circular-card">
      <div className="absa-circular-ring-wrap">
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={trackColor}
            strokeWidth={stroke}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
            style={{ transition: "stroke-dashoffset 0.6s ease" }}
          />
        </svg>
        <span className="absa-circular-value" style={{ color }}>
          {isFiniteNumber(percentage) ? `${numberFormatter.format(Math.round(percentage))}%` : "—"}
        </span>
      </div>
      <p className="absa-circular-label">{label}</p>
      <p className="absa-circular-desc">{description}</p>
    </article>
  );
}

/* ─── Custom Tooltip ─────────────────────────────────────────── */

function AbsaTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="sentiment-chart-tooltip">
      <strong style={{ marginBottom: 2 }}>{label}</strong>
      {payload.map((entry) => (
        <span
          key={entry.name}
          style={{ display: "flex", alignItems: "center", gap: 7, color: "#64748b" }}
        >
          <span
            style={{
              width: 10,
              height: 10,
              borderRadius: 3,
              flexShrink: 0,
              background: entry.fill,
            }}
          />
          <span style={{ color: "#1e293b" }}>{entry.name}:</span>
          <strong style={{ marginLeft: "auto", color: "#0f172a" }}>
            {formatNumber(entry.value)}
          </strong>
        </span>
      ))}
    </div>
  );
}

/* ─── Main Page ──────────────────────────────────────────────── */

function ABSAAnalysis() {
  const [rows, setRows] = useState([]);
  const [status, setStatus] = useState("loading");
  const [selectedAspect, setSelectedAspect] = useState("all");
  const [reloadKey, setReloadKey] = useState(0);
  const [review, setReview] = useState("");
  const [analysis, setAnalysis] = useState(null);
  const [analysisStatus, setAnalysisStatus] = useState("idle");
  const [analysisError, setAnalysisError] = useState("");

  async function handleAnalyzeReview(event) {
    event.preventDefault();
    const submittedReview = review.trim();
    if (!submittedReview) {
      setAnalysisError("Masukkan teks ulasan sebelum menjalankan analisis.");
      setAnalysisStatus("error");
      setAnalysis(null);
      return;
    }

    setAnalysis(null);
    setAnalysisError("");
    setAnalysisStatus("loading");
    try {
      const result = await analyzeAspects(submittedReview);
      setAnalysis(result);
      setAnalysisStatus("success");
    } catch {
      setAnalysisError(
        "Ulasan belum dapat dianalisis saat ini. Silakan coba kembali.",
      );
      setAnalysisStatus("error");
    }
  }

  useEffect(() => {
    let active = true;

    async function loadAbsa() {
      setStatus("loading");

      try {
        const data = await getAbsaSummary();
        if (active) {
          setRows(data);
          setSelectedAspect("all");
          setStatus("success");
        }
      } catch {
        if (active) {
          setStatus("error");
        }
      }
    }

    loadAbsa();

    return () => {
      active = false;
    };
  }, [reloadKey]);

  const aspects = useMemo(
    () =>
      rows
        .map((row) => row.aspect)
        .filter((aspect) => typeof aspect === "string" && aspect.trim()),
    [rows],
  );

  const visibleRows =
    selectedAspect === "all"
      ? rows
      : rows.filter((row) => row.aspect === selectedAspect);

  /* Grouped bar always shows all aspects regardless of filter */
  const chartData = rows
    .filter((row) => typeof row.aspect === "string")
    .map((row) => ({
      aspect: row.aspect,
      Positif: isFiniteNumber(row.positive) ? row.positive : 0,
      Negatif: isFiniteNumber(row.negative) ? row.negative : 0,
    }));

  /* Metric 1 – overall positive rate across all aspects */
  const totalPositive = rows.reduce(
    (acc, r) => acc + (isFiniteNumber(r.positive) ? r.positive : 0),
    0,
  );
  const totalReviews = rows.reduce(
    (acc, r) => acc + (isFiniteNumber(r.total_reviews) ? r.total_reviews : 0),
    0,
  );
  const overallPositiveRate =
    totalReviews > 0 ? (totalPositive / totalReviews) * 100 : null;

  /* Metric 2 – dominant aspect coverage (most reviews) */
  const maxAspectTotal = rows.reduce(
    (acc, r) => Math.max(acc, isFiniteNumber(r.total_reviews) ? r.total_reviews : 0),
    0,
  );
  const dominantAspect = rows.find((r) => r.total_reviews === maxAspectTotal);
  const dominantCoverage =
    totalReviews > 0 && maxAspectTotal > 0
      ? (maxAspectTotal / totalReviews) * 100
      : null;

  const matchedAspects = Array.isArray(analysis?.aspects)
    ? analysis.aspects
    : [];

  return (
    <div className="sentiment-page">
      <HeroBanner
        label="ANALISIS ASPEK (ABSA)"
        title="Memahami Sentimen di Setiap Aspek Game"
        description="Aspect-Based Sentiment Analysis (ABSA) membantu melihat tanggapan pemain pada gameplay, grafis, cerita, performa, dan multiplayer. Informasi ini membantu menemukan aspek game yang paling sering mendapat respons positif maupun negatif."
        aside={
          status === "success" && (
            <label className="absa-filter">
              <span>Filter aspek</span>
              <select
                value={selectedAspect}
                onChange={(event) => setSelectedAspect(event.target.value)}
              >
                <option value="all">Semua aspek</option>
                {aspects.map((aspect) => (
                  <option key={aspect} value={aspect}>
                    {aspect}
                  </option>
                ))}
              </select>
            </label>
          )
        }
      />

      {/* ── Review analysis form ──────────────────────────── */}
      <section className="sentiment-section" aria-labelledby="absa-api-title">
        <div className="sentiment-section-heading">
          <div>
            <h3 id="absa-api-title">Tinjau satu ulasan</h3>
            <p>
              Aspek dikenali dari istilah yang muncul dalam teks. Sentimen yang
              ditampilkan menggambarkan keseluruhan ulasan, bukan penilaian
              terpisah untuk setiap kalimat.
            </p>
          </div>
        </div>
        <form className="analysis-form" onSubmit={handleAnalyzeReview}>
          <label className="analysis-form-field" htmlFor="absa-review">
            Teks ulasan
            <textarea
              id="absa-review"
              onChange={(event) => setReview(event.target.value)}
              placeholder="Masukkan ulasan yang ingin dianalisis"
              required
              value={review}
            />
          </label>
          <button
            className="analysis-submit"
            disabled={analysisStatus === "loading"}
            type="submit"
          >
            {analysisStatus === "loading"
              ? "Menganalisis..."
              : "Analisis ulasan"}
          </button>
        </form>

        {analysisStatus === "loading" && (
          <div className="dashboard-state" role="status" aria-live="polite">
            <span className="loading-indicator" aria-hidden="true" />
            <span>Ulasan sedang ditinjau...</span>
          </div>
        )}
        {analysisStatus === "error" && (
          <div className="dashboard-error" role="alert">
            <div>
              <h3>Analisis ABSA gagal</h3>
              <p>{analysisError}</p>
            </div>
          </div>
        )}
        {analysisStatus === "success" && analysis && (
          <div className="analysis-result">
            <dl className="analysis-result-grid" aria-live="polite">
              <div>
                <dt>Sentimen seluruh ulasan</dt>
                <dd>{formatSentimentLabel(analysis.review_sentiment)}</dd>
              </div>
              <div>
                <dt>Skor model</dt>
                <dd>{formatNumber(analysis.review_sentiment_score)}</dd>
              </div>
              <div>
                <dt>Cakupan sentimen</dt>
                <dd>
                  {analysis.sentiment_scope === "entire_review"
                    ? "Seluruh ulasan"
                    : "—"}
                </dd>
              </div>
            </dl>
            {matchedAspects.length === 0 ? (
              <div className="dashboard-empty" role="status">
                Tidak ada keyword aspek yang cocok pada ulasan ini.
              </div>
            ) : (
              <div className="analysis-aspect-list">
                {matchedAspects.map((aspect) => (
                  <article
                    className="analysis-aspect-card"
                    key={aspect.aspect}
                  >
                    <h4>{aspect.aspect}</h4>
                    <p>
                      Istilah yang ditemukan:{" "}
                      {aspect.matched_keywords.join(", ")}
                    </p>
                    <p>
                      Sentimen ulasan:{" "}
                      {formatSentimentLabel(aspect.review_sentiment)} (
                      {formatNumber(aspect.score)})
                    </p>
                  </article>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* ── Loading / error / empty states ───────────────── */}
      {status === "loading" && (
        <div className="dashboard-state" role="status" aria-live="polite">
          <span className="loading-indicator" aria-hidden="true" />
          <span>Memuat ringkasan aspek...</span>
        </div>
      )}

      {status === "error" && (
        <div className="dashboard-error" role="alert">
          <div>
            <h3>Data ABSA gagal dimuat</h3>
            <p>
              Ringkasan aspek belum dapat dimuat. Silakan coba kembali.
            </p>
          </div>
          <button
            className="dashboard-retry"
            onClick={() => setReloadKey((key) => key + 1)}
            type="button"
          >
            Coba lagi
          </button>
        </div>
      )}

      {status === "success" && rows.length === 0 && (
        <div className="dashboard-empty" role="status">
          Ringkasan tanggapan per aspek belum tersedia.
        </div>
      )}

      {/* ── Main visualisasi ─────────────────────────────── */}
      {status === "success" && rows.length > 0 && (
        <>
          {/* Stat summary */}
          <section className="dashboard-stat-grid" aria-label="Metrik ABSA">
            <article className="dashboard-stat-card">
              <p className="dashboard-stat-label">Jumlah aspek</p>
              <p className="dashboard-stat-value">{formatNumber(rows.length)}</p>
            </article>
            <article className="dashboard-stat-card">
              <p className="dashboard-stat-label">Total ulasan tercatat</p>
              <p className="dashboard-stat-value">{formatNumber(totalReviews)}</p>
            </article>
          </section>

          {/* Grouped bar + circular progress – two-column layout */}
          <section className="absa-viz-row" aria-labelledby="absa-chart-title">
            {/* Left: Grouped Bar Chart */}
            <article className="absa-viz-chart-card">
              <header className="sentiment-section-heading">
                <div>
                  <h3 id="absa-chart-title">Tanggapan positif dan negatif per aspek</h3>
                  <p>
                    Perbandingan jumlah ulasan positif dan negatif untuk setiap aspek game.
                  </p>
                </div>
              </header>
              {chartData.length > 0 ? (
                <div className="sentiment-chart">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={chartData}
                      barCategoryGap="28%"
                      barGap={4}
                    >
                      <CartesianGrid
                        stroke={chartGridColor}
                        strokeDasharray="3 3"
                        vertical={false}
                      />
                      <XAxis dataKey="aspect" tick={chartAxis} />
                      <YAxis
                        allowDecimals={false}
                        tickFormatter={formatNumber}
                        tick={chartAxis}
                        width={72}
                      />
                      <Tooltip
                        content={<AbsaTooltip />}
                        cursor={chartCursorStyle}
                      />
                      <Legend
                        wrapperStyle={{
                          fontSize: 12,
                          color: "var(--color-muted)",
                        }}
                      />
                      <Bar
                        dataKey="Positif"
                        fill="var(--color-positive)"
                        radius={[4, 4, 0, 0]}
                      />
                      <Bar
                        dataKey="Negatif"
                        fill="var(--color-negative)"
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="sentiment-empty">
                  Belum ada kategori aspek untuk ditampilkan pada grafik.
                </div>
              )}
            </article>

            {/* Right: Circular progress indicators */}
            <aside className="absa-viz-rings">
              <header className="absa-viz-rings-header">
                <h3>Indikator Kunci</h3>
                <p>Dihitung dari data ABSA yang tersedia.</p>
              </header>

              <CircularProgress
                percentage={overallPositiveRate}
                color="var(--color-negative)"
                trackColor="var(--color-orange-track)"
                label="Tingkat Sentimen Positif"
                description={
                  totalReviews > 0
                    ? `${formatNumber(totalPositive)} dari ${formatNumber(totalReviews)} ulasan bernilai positif`
                    : "Data belum tersedia"
                }
              />

              <CircularProgress
                percentage={dominantCoverage}
                color="var(--color-orange)"
                trackColor="var(--color-teal-track)"
                label="Aspek Paling Dominan"
                description={
                  dominantAspect
                    ? `${dominantAspect.aspect} · ${formatNumber(maxAspectTotal)} dari ${formatNumber(totalReviews)} ulasan`
                    : "Data belum tersedia"
                }
              />
            </aside>
          </section>

          {/* Detail table */}
          <section className="sentiment-section">
            <div className="sentiment-section-heading">
              <div>
                <h3>Rincian tanggapan per aspek</h3>
                <p>Angka menunjukkan jumlah dan proporsi ulasan yang tersedia.</p>
              </div>
            </div>
            <div className="absa-table-wrapper">
              <table className="absa-table">
                <thead>
                  <tr>
                    <th scope="col">Aspek</th>
                    <th scope="col">Positif</th>
                    <th scope="col">Negatif</th>
                    <th scope="col">Positif (%)</th>
                    <th scope="col">Negatif (%)</th>
                    <th scope="col">Total ulasan</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleRows.map((row) => (
                    <tr key={row.id}>
                      <th scope="row">
                        {typeof row.aspect === "string" ? row.aspect : "—"}
                      </th>
                      <td>{formatNumber(row.positive)}</td>
                      <td>{formatNumber(row.negative)}</td>
                      <td>{formatPercentage(row.positive_pct)}</td>
                      <td>{formatPercentage(row.negative_pct)}</td>
                      <td>{formatNumber(row.total_reviews)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

export default ABSAAnalysis;

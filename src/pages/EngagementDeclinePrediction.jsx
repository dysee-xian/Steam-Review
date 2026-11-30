import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  CircleCheck,
  CircleX,
  Users,
} from "lucide-react";
import { getEngagementBatchAnalysis } from "../services/api";
import { getEngagementEvaluationMetrics } from "../services/engagementPredictionService";
import HeroBanner from "../components/ui/HeroBanner";
import ChartCard from "../components/ui/ChartCard";
import StatCard from "../components/ui/StatCard";

const numberFormatter = new Intl.NumberFormat("id-ID", {
  maximumFractionDigits: 4,
});

const pctFormatter = new Intl.NumberFormat("id-ID", {
  maximumFractionDigits: 2,
});

function formatMetric(value) {
  return typeof value === "number" && Number.isFinite(value)
    ? numberFormatter.format(value)
    : "—";
}

function formatPct(value) {
  return typeof value === "number" && Number.isFinite(value)
    ? `${pctFormatter.format(value * 100)}%`
    : "—";
}

function getMetricLabel(name) {
  const labels = {
    accuracy: "Akurasi",
    balanced_accuracy: "Akurasi seimbang",
    roc_auc: "Kemampuan membedakan kelas (ROC AUC)",
  };
  return labels[name] ?? name.replace(/_/g, " ");
}

function EngagementDeclinePrediction() {
  const [analysis, setAnalysis] = useState(null);
  const [status, setStatus] = useState("loading");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;

    async function loadAnalysis() {
      setStatus("loading");
      try {
        /* Try FastAPI first; it bundles model config + Firebase evaluation metrics */
        const result = await getEngagementBatchAnalysis();
        if (active) {
          setAnalysis(result);
          setStatus("success");
        }
      } catch {
        /* FastAPI offline — read evaluation metrics directly from Firebase */
        try {
          const metrics = await getEngagementEvaluationMetrics();
          if (active) {
            setAnalysis({
              analysis_status: "blocked",
              firebase_error: null,
              evaluation_metrics: metrics ?? {},
              evaluation_metrics_status: metrics ? "available" : "not_available",
              model_configuration: null,
              summary: null,
              predictions: null,
              _source: "firebase_direct",
            });
            setStatus("success");
          }
        } catch {
          if (active) {
            setStatus("error");
          }
        }
      }
    }

    loadAnalysis();
    return () => {
      active = false;
    };
  }, [reloadKey]);

  const model = analysis?.model_configuration;
  const evaluationMetrics = useMemo(
    () =>
      Object.entries(analysis?.evaluation_metrics ?? {}).filter(
        ([, value]) => typeof value === "number" && Number.isFinite(value),
      ),
    [analysis],
  );

  /* Derive summary stats from predictions if available */
  const predictions = analysis?.predictions ?? analysis?.summary;
  const totalPredicted =
    typeof predictions?.total_players === "number"
      ? predictions.total_players
      : null;
  const declineCount =
    typeof predictions?.decline_count === "number"
      ? predictions.decline_count
      : null;
  const noDeclineCount =
    typeof predictions?.no_decline_count === "number"
      ? predictions.no_decline_count
      : null;
  const declinePct =
    totalPredicted && declineCount
      ? declineCount / totalPredicted
      : null;
  const noDeclinePct =
    totalPredicted && noDeclineCount
      ? noDeclineCount / totalPredicted
      : null;

  return (
    <div className="playtime-page">
      <HeroBanner
        label="PREDIKSI KETERLIBATAN"
        title="Risiko Penurunan Keterlibatan Pemain"
        description="Model ini memperkirakan kemungkinan aktivitas pemain menurun. Prediksi hanya ditampilkan jika data pemain cukup untuk dianalisis."
        aside={<span className="playtime-status">Analisis otomatis</span>}
      />

      {status === "loading" && (
        <div className="dashboard-state" role="status" aria-live="polite">
          <span className="loading-indicator" aria-hidden="true" />
          <span>Menyiapkan ringkasan analisis...</span>
        </div>
      )}

      {status === "error" && (
        <div className="dashboard-error" role="alert">
          <div>
            <h3>Ringkasan analisis gagal dimuat</h3>
            <p>
              Informasi analisis belum dapat dimuat. Silakan coba beberapa saat
              lagi.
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

      {status === "success" && (
        <>
          {/* Status banner */}
          <div className="dashboard-empty" role="status">
            {analysis.analysis_status === "blocked"
              ? "Belum ada hasil prediksi per pemain. Data yang tersedia belum cukup untuk menyusun seluruh indikator aktivitas yang diperlukan, sehingga model tidak dijalankan dan angka prediksi tidak ditampilkan."
              : "Status prediksi belum tersedia."}
          </div>

          {analysis.firebase_error && (
            <div className="dashboard-error" role="alert">
              <div>
                <h3>Ringkasan pendukung belum tersedia</h3>
                <p>
                  Informasi evaluasi model tidak dapat dimuat saat ini. Status
                  prediksi tetap ditampilkan tanpa membuat angka pengganti.
                </p>
              </div>
            </div>
          )}

          {analysis._source === "firebase_direct" && (
            <div className="persona-data-note" role="status">
              <span className="persona-data-note-icon" aria-hidden="true">
                <Activity size={18} />
              </span>
              <p>
                Data metrik evaluasi ditampilkan langsung dari Firebase.
                Konfigurasi model tidak tersedia karena backend sedang offline.
              </p>
            </div>
          )}

          {/* Summary stats – shown when batch predictions are available */}
          <section
            className="dashboard-stat-grid engagement-stats-grid"
            aria-label="Ringkasan prediksi keterlibatan"
          >
            <StatCard
              icon={Users}
              label="Pemain yang diprediksi"
              value={totalPredicted !== null ? String(totalPredicted) : "—"}
              note={totalPredicted !== null ? "Jumlah pemain dalam batch" : "Prediksi batch belum tersedia"}
              tone="tone-blue"
            />
            <StatCard
              icon={Activity}
              label="Keterlibatan menurun"
              value={declineCount !== null ? String(declineCount) : "—"}
              note={declineCount !== null ? "Pemain dengan risiko penurunan" : "Belum dapat dihitung"}
              tone="tone-orange"
            />
            <StatCard
              icon={Activity}
              label="Persentase menurun"
              value={formatPct(declinePct)}
              note={declinePct !== null ? "Proporsi pemain berisiko" : "Belum dapat dihitung"}
              tone="tone-orange"
            />
            <StatCard
              icon={CircleCheck}
              label="Tidak menurun"
              value={noDeclineCount !== null ? String(noDeclineCount) : "—"}
              note={noDeclineCount !== null ? "Pemain dengan keterlibatan stabil" : "Belum dapat dihitung"}
              tone="tone-teal"
            />
            <StatCard
              icon={CircleX}
              label="Persentase tidak menurun"
              value={formatPct(noDeclinePct)}
              note={noDeclinePct !== null ? "Proporsi pemain stabil" : "Belum dapat dihitung"}
              tone="tone-rose"
            />
          </section>

          <ChartCard
            id="engagement-distribution-title"
            title="Hasil menurut tingkat keterlibatan"
            description="Distribusi hasil akan tersedia setelah fitur pemain yang diperlukan dapat dibentuk dari sumber data."
          >
            <div className="dashboard-empty" role="status">
              Belum ada prediksi per pemain untuk divisualisasikan.
            </div>
          </ChartCard>

          <ChartCard
            id="engagement-players-title"
            title="Hasil analisis pemain"
            description="Rincian hanya ditampilkan jika seluruh data aktivitas yang diperlukan tersedia."
          >
            <div className="dashboard-empty" role="status">
              Belum ada rincian hasil prediksi pemain.
            </div>
          </ChartCard>

          {/* Model configuration + evaluation metrics */}
          {(model || evaluationMetrics.length > 0) && (
            <ChartCard
              id="engagement-model-title"
              title="Tentang metode analisis"
              description="Model menggunakan gradient boosting untuk mempelajari pola aktivitas. Batas keputusan mengikuti konfigurasi model."
            >
              {model && (
                <dl className="analysis-result-grid">
                  <div>
                    <dt>Metode</dt>
                    <dd>Gradient boosting berbasis histogram</dd>
                  </div>
                  <div>
                    <dt>Batas keputusan</dt>
                    <dd>
                      {typeof model.threshold === "number" &&
                      Number.isFinite(model.threshold)
                        ? `${formatMetric(model.threshold * 100)}%`
                        : "—"}
                    </dd>
                  </div>
                  {Object.entries(model.class_labels ?? {}).map(
                    ([classId, label]) => (
                      <div key={classId}>
                        <dt>Kategori {classId}</dt>
                        <dd>{label}</dd>
                      </div>
                    ),
                  )}
                </dl>
              )}

              <div className="engagement-evaluation-heading">
                <h3>Metrik evaluasi tersimpan</h3>
                <p>
                  Metrik ini mengukur kinerja model saat evaluasi sebelumnya,
                  bukan jumlah prediksi pemain saat ini.
                </p>
              </div>
              {evaluationMetrics.length > 0 ? (
                <div className="playtime-metric-grid">
                  {evaluationMetrics.map(([name, value]) => (
                    <article className="playtime-metric-card" key={name}>
                      <p>{getMetricLabel(name)}</p>
                      <strong>{formatMetric(value)}</strong>
                    </article>
                  ))}
                </div>
              ) : (
                <div className="dashboard-empty" role="status">
                  Metrik evaluasi belum tersedia.
                </div>
              )}
            </ChartCard>
          )}

          {/* Standalone evaluation section when model config is absent (Firebase direct) */}
          {!model && evaluationMetrics.length === 0 && (
            <ChartCard
              id="engagement-model-title"
              title="Metrik evaluasi model"
              description="Metrik kinerja model yang tersimpan di Firebase."
            >
              <div className="dashboard-empty" role="status">
                Metrik evaluasi belum tersedia di Firebase.
              </div>
            </ChartCard>
          )}
        </>
      )}
    </div>
  );
}

export default EngagementDeclinePrediction;

import { useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ArrowDown, ArrowUp, Gauge, Users } from "lucide-react";
import { getPersonaBatchAnalysis } from "../services/api";
import { getPersonas } from "../services/personaService";
import {
  chartAxis,
  chartCursorStyle,
  chartGridColor,
  chartPalette,
  chartTooltipStyle,
} from "../components/chartTheme";
import HeroBanner from "../components/ui/HeroBanner";
import ChartCard from "../components/ui/ChartCard";
import StatCard from "../components/ui/StatCard";

const numberFormatter = new Intl.NumberFormat("id-ID", {
  maximumFractionDigits: 4,
});

function formatNumber(value) {
  return typeof value === "number" && Number.isFinite(value)
    ? numberFormatter.format(value)
    : "—";
}

/* Build a minimal batch analysis result directly from raw Firebase persona rows */
function buildAnalysisFromFirebase(personas) {
  if (!personas || personas.length === 0) {
    return { analysis_status: "unavailable", persona_groups: [], criteria_contributions: [] };
  }

  const groups = personas.map((p) => ({
    source_key: p.id,
    persona: p.persona ?? `Persona ${p.cluster}`,
    total_players: p.total_players ?? p.player_count ?? 0,
    avg_saw_score: p.avg_saw_score ?? null,
    avg_criteria: {
      review_count: p.avg_reviews ?? p.review_count ?? null,
      avg_playtime_hours: p.avg_playtime_hours ?? null,
      avg_games_owned: p.avg_games_owned ?? null,
      avg_helpful_votes: p.avg_helpful_votes ?? null,
    },
  }));

  const totalPlayers = groups.reduce((acc, g) => acc + (g.total_players || 0), 0);
  const weightedScore = groups.reduce(
    (acc, g) =>
      typeof g.avg_saw_score === "number" && Number.isFinite(g.avg_saw_score)
        ? acc + g.avg_saw_score * (g.total_players || 0)
        : acc,
    0,
  );
  const averageSawScore = totalPlayers > 0 ? weightedScore / totalPlayers : null;

  return {
    analysis_status: "summary_only",
    players_in_summary: totalPlayers,
    average_saw_score: averageSawScore,
    highest_player_score: null,
    lowest_player_score: null,
    persona_groups: groups,
    criteria_contributions: [],
    _source: "firebase_direct",
  };
}

function PlayerPersona() {
  const [analysis, setAnalysis] = useState(null);
  const [status, setStatus] = useState("loading");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;

    async function loadAnalysis() {
      setStatus("loading");
      try {
        /* Try FastAPI first; it performs full SAW scoring */
        const result = await getPersonaBatchAnalysis();
        if (active) {
          setAnalysis(result);
          setStatus("success");
        }
      } catch {
        /* FastAPI unavailable — fall back to direct Firebase read */
        try {
          const personas = await getPersonas();
          if (active) {
            setAnalysis(buildAnalysisFromFirebase(personas));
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

  const groups = analysis?.persona_groups ?? [];
  const contributionData = useMemo(
    () =>
      (analysis?.criteria_contributions ?? []).map((item) => ({
        criterion: item.criterion.replace(/_/g, " "),
        contribution: item.contribution,
      })),
    [analysis],
  );
  const groupScoreData = useMemo(
    () =>
      groups
        .filter(
          (g) => typeof g.avg_saw_score === "number" && Number.isFinite(g.avg_saw_score),
        )
        .map((group) => ({
          persona: group.persona,
          average: group.avg_saw_score,
        })),
    [groups],
  );

  return (
    <div className="persona-page">
      <HeroBanner
        label="KARAKTERISTIK PEMAIN (SAW)"
        title="Karakteristik Pemain dengan SAW"
        description="Simple Additive Weighting (SAW) menggabungkan indikator ulasan, waktu bermain, game yang dimiliki, dan suara membantu untuk merangkum karakteristik kelompok pemain."
        aside={<span className="dashboard-source">Ringkasan pemain</span>}
      />

      {status === "loading" && (
        <div className="dashboard-state" role="status" aria-live="polite">
          <span className="loading-indicator" aria-hidden="true" />
          <span>Menyiapkan ringkasan karakteristik pemain...</span>
        </div>
      )}

      {status === "error" && (
        <div className="dashboard-error" role="alert">
          <div>
            <h3>Analisis persona gagal dimuat</h3>
            <p>
              Ringkasan pemain belum dapat dimuat. Silakan coba kembali.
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

      {status === "success" && analysis?.analysis_status === "unavailable" && (
        <div className="dashboard-empty" role="status">
          Ringkasan karakteristik pemain belum tersedia. Skor tidak ditampilkan
          tanpa data pendukung yang memadai.
        </div>
      )}

      {status === "success" && analysis?.analysis_status === "summary_only" && (
        <>
          {analysis._source === "firebase_direct" && (
            <div className="persona-data-note" role="status">
              <span className="persona-data-note-icon" aria-hidden="true">
                <Users size={18} />
              </span>
              <p>
                Data ditampilkan langsung dari ringkasan Firebase. Skor SAW
                individual dan kontribusi kriteria tidak tersedia karena
                backend sedang offline.
              </p>
            </div>
          )}

          {analysis._source !== "firebase_direct" && (
            <div className="persona-data-note" role="status">
              <span className="persona-data-note-icon" aria-hidden="true">
                <Users size={18} />
              </span>
              <p>
                Ringkasan ini dihitung dari data agregat kelompok yang tersedia.
                Skor tertinggi dan terendah per individu belum tersedia.
              </p>
            </div>
          )}

          <section
            className="dashboard-stat-grid persona-stats-grid"
            aria-label="Ringkasan SAW"
          >
            <StatCard
              icon={Users}
              label="Pemain dalam ringkasan"
              value={formatNumber(analysis.players_in_summary)}
              note="Jumlah pada kelompok yang tersedia"
              tone="tone-blue"
            />
            <StatCard
              icon={Gauge}
              label="Rata-rata skor SAW"
              value={formatNumber(analysis.average_saw_score)}
              note="Rata-rata tertimbang dari agregat"
              tone="tone-teal"
            />
            <StatCard
              icon={ArrowUp}
              label="Skor tertinggi individu"
              value="—"
              note="Data individual belum tersedia"
              tone="tone-orange"
            />
            <StatCard
              icon={ArrowDown}
              label="Skor terendah individu"
              value="—"
              note="Data individual belum tersedia"
              tone="tone-rose"
            />
          </section>

          {groupScoreData.length > 0 && (
            <ChartCard
              id="persona-score-chart-title"
              title="Rata-rata skor SAW per kelompok"
              description="Perbandingan nilai rata-rata kelompok, bukan skor setiap pemain."
            >
              <div className="sentiment-chart">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={groupScoreData}>
                    <CartesianGrid
                      stroke={chartGridColor}
                      strokeDasharray="3 3"
                      vertical={false}
                    />
                    <XAxis dataKey="persona" tick={chartAxis} />
                    <YAxis
                      tick={chartAxis}
                      tickFormatter={formatNumber}
                      width={78}
                    />
                    <Tooltip
                      contentStyle={chartTooltipStyle}
                      cursor={chartCursorStyle}
                      formatter={(value) => [
                        formatNumber(value),
                        "Rata-rata skor SAW",
                      ]}
                    />
                    <Bar
                      dataKey="average"
                      name="Rata-rata skor SAW"
                      radius={[5, 5, 0, 0]}
                    >
                      {groupScoreData.map((item, index) => (
                        <Cell
                          key={item.persona}
                          fill={
                            [
                              chartPalette.blue,
                              chartPalette.lavender,
                              chartPalette.teal,
                              chartPalette.sage,
                              chartPalette.amber,
                              chartPalette.rose,
                            ][index % 6]
                          }
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartCard>
          )}

          {contributionData.length > 0 && (
            <ChartCard
              id="persona-contribution-title"
              title="Kontribusi indikator terhadap skor SAW"
              description="Kontribusi berdasarkan rata-rata indikator kelompok, bobot, dan acuan normalisasi yang telah ditetapkan."
            >
              <div className="sentiment-chart">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={contributionData}>
                    <CartesianGrid
                      stroke={chartGridColor}
                      strokeDasharray="3 3"
                      vertical={false}
                    />
                    <XAxis dataKey="criterion" tick={chartAxis} />
                    <YAxis
                      tick={chartAxis}
                      tickFormatter={formatNumber}
                      width={78}
                    />
                    <Tooltip
                      contentStyle={chartTooltipStyle}
                      cursor={chartCursorStyle}
                      formatter={(value) => [
                        formatNumber(value),
                        "Kontribusi",
                      ]}
                    />
                    <Bar
                      dataKey="contribution"
                      name="Kontribusi SAW"
                      radius={[5, 5, 0, 0]}
                    >
                      {contributionData.map((item, index) => (
                        <Cell
                          key={item.criterion}
                          fill={
                            [
                              chartPalette.blue,
                              chartPalette.sage,
                              chartPalette.lavender,
                              chartPalette.rose,
                              chartPalette.amber,
                              chartPalette.teal,
                            ][index % 6]
                          }
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartCard>
          )}

          <ChartCard
            id="persona-group-table-title"
            title="Ringkasan kelompok pemain"
            description="Jumlah pemain dan rata-rata indikator pada setiap kelompok."
          >
            {groups.length > 0 ? (
              <div className="absa-table-wrapper">
                <table className="absa-table">
                  <thead>
                    <tr>
                      <th scope="col">Persona</th>
                      <th scope="col">Pemain</th>
                      <th scope="col">Rata-rata skor SAW</th>
                      <th scope="col">Rata-rata ulasan</th>
                      <th scope="col">Rata-rata waktu bermain</th>
                      <th scope="col">Rata-rata game dimiliki</th>
                      <th scope="col">Rata-rata suara membantu</th>
                    </tr>
                  </thead>
                  <tbody>
                    {groups.map((group) => (
                      <tr key={group.source_key}>
                        <th scope="row">{group.persona}</th>
                        <td>{formatNumber(group.total_players)}</td>
                        <td>{formatNumber(group.avg_saw_score)}</td>
                        <td>
                          {formatNumber(group.avg_criteria?.review_count)}
                        </td>
                        <td>
                          {formatNumber(
                            group.avg_criteria?.avg_playtime_hours,
                          )}
                        </td>
                        <td>
                          {formatNumber(group.avg_criteria?.avg_games_owned)}
                        </td>
                        <td>
                          {formatNumber(group.avg_criteria?.avg_helpful_votes)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="dashboard-empty">
                Ringkasan kelompok persona tidak tersedia.
              </div>
            )}
          </ChartCard>

          <div className="dashboard-chart-empty" role="status">
            Distribusi skor dan tabel hasil per pemain belum dapat ditampilkan
            karena sumber saat ini hanya menyediakan ringkasan agregat.
          </div>
        </>
      )}
    </div>
  );
}

export default PlayerPersona;

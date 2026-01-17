import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiFetch } from "../api";
import { socket } from "../socket";

type DuelSummary = {
  id: string;
  name: string;
  creator: string;
  mode: "TIMED" | "SPEED";
  status: "PREPARING" | "READY" | "RUNNING" | "ENDED";
  startAt: string;
  endAt: string;
  durationMinutes: number;
  penaltyMinutes: number;
  hasPassword: boolean;
};

export default function HomePage() {
  const [duels, setDuels] = useState<DuelSummary[]>([]);
  const [pageSize, setPageSize] = useState(6);
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();

  const fetchDuels = async () => {
    try {
      const data = await apiFetch<DuelSummary[]>("/api/duels");
      setDuels(data);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  useEffect(() => {
    fetchDuels();
    socket.connect();
    socket.emit("join-duel-list");
    const handler = () => fetchDuels();
    socket.on("duel-list-update", handler);
    const timer = setInterval(fetchDuels, 30000);
    return () => {
      socket.off("duel-list-update", handler);
      clearInterval(timer);
    };
  }, []);

  const totalPages = Math.max(1, Math.ceil(duels.length / pageSize));
  const pageData = useMemo(() => {
    const start = (page - 1) * pageSize;
    return duels.slice(start, start + pageSize);
  }, [duels, page, pageSize]);

  useEffect(() => {
    if (page > totalPages) {
      setPage(totalPages);
    }
  }, [totalPages, page]);

  const statusBadge = (status: DuelSummary["status"]) => {
    if (status === "RUNNING") return "badge running";
    if (status === "ENDED") return "badge ended";
    return "badge ready";
  };

  return (
    <>
      <main className="container">
        <div className="title-row">
          <h2>duel 列表</h2>
          <button className="btn" onClick={() => navigate("/create")}>Create duel</button>
        </div>
        <div className="card stagger">
          {error && <div style={{ color: "var(--bad)" }}>{error}</div>}
          {pageData.map((duel) => (
            <div
              key={duel.id}
              className="room-row"
              role="button"
              onClick={() => navigate(`/duel/${duel.id}`)}
            >
              <div>
                <div style={{ fontWeight: 600 }}>{duel.name}</div>
                <div className="badge-inline">{duel.creator}</div>
              </div>
              <div>
                <div>{new Date(duel.startAt).toLocaleString()}</div>
                <div className="badge-inline">结束: {new Date(duel.endAt).toLocaleString()}</div>
              </div>
              <div>
                <div>{duel.durationMinutes} min</div>
                <div className="badge-inline" style={{ textTransform: "capitalize" }}>
                  {duel.mode.toLowerCase()}
                </div>
              </div>
              <div className={statusBadge(duel.status)}>
                {duel.status === "READY"
                  ? "未开始"
                  : duel.status === "RUNNING"
                  ? "进行中"
                  : "已结束"}
              </div>
            </div>
          ))}
          {pageData.length === 0 && <div>暂无 duel</div>}
        </div>
        <div className="pagination-bar">
          <span>每页显示</span>
          <select
            className="input"
            style={{ width: 90 }}
            value={pageSize}
            onChange={(event) => setPageSize(Number(event.target.value))}
          >
            {[4, 6, 8, 10].map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="btn secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>
              Prev
            </button>
            <span>
              {page} / {totalPages}
            </span>
            <button
              className="btn secondary"
              disabled={page === totalPages}
              onClick={() => setPage(page + 1)}
            >
              Next
            </button>
          </div>
        </div>
      </main>
    </>
  );
}

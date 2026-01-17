import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiFetchForm } from "../api";

export default function CreateDuelPage() {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<"TIMED" | "SPEED">("TIMED");
  const [penaltyMinutes, setPenaltyMinutes] = useState(5);
  const [startAt, setStartAt] = useState(() => {
    const date = new Date(Date.now() + 2 * 60_000);
    const tzOffset = date.getTimezoneOffset() * 60000;
    return new Date(date.getTime() - tzOffset).toISOString().slice(0, 16);
  });
  const [endAt, setEndAt] = useState("");
  const [durationMinutes, setDurationMinutes] = useState<number | "">("");
  const [lastEdited, setLastEdited] = useState<"end" | "duration" | null>(null);
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [docxFile, setDocxFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const computeDuration = (startValue: string, endValue: string) => {
    if (!startValue || !endValue) return "";
    const start = new Date(startValue);
    const end = new Date(endValue);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return "";
    return Math.max(1, Math.ceil((end.getTime() - start.getTime()) / 60000));
  };

  const toLocalInputValue = (date: Date) => {
    const tzOffset = date.getTimezoneOffset() * 60000;
    return new Date(date.getTime() - tzOffset).toISOString().slice(0, 16);
  };

  const computeEnd = (startValue: string, durationValue: number) => {
    if (!startValue || !durationValue) return "";
    const start = new Date(startValue);
    if (Number.isNaN(start.getTime())) return "";
    const end = new Date(start.getTime() + durationValue * 60000);
    return toLocalInputValue(end);
  };

  const updateStart = (value: string) => {
    setStartAt(value);
    if (lastEdited === "end" && endAt) {
      setDurationMinutes(computeDuration(value, endAt));
    }
    if (lastEdited === "duration" && durationMinutes) {
      setEndAt(computeEnd(value, Number(durationMinutes)));
    }
  };

  const updateEnd = (value: string) => {
    setEndAt(value);
    setLastEdited("end");
    const duration = computeDuration(startAt, value);
    if (duration) {
      setDurationMinutes(duration);
    }
  };

  const updateDuration = (value: string) => {
    const parsed = value ? Number(value) : "";
    setDurationMinutes(parsed);
    setLastEdited("duration");
    if (parsed && startAt) {
      setEndAt(computeEnd(startAt, parsed));
    }
  };

  const canSubmit = useMemo(() => {
    return name && startAt && pdfFile && docxFile;
  }, [name, startAt, pdfFile, docxFile]);

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setLoading(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("name", name);
      form.append("mode", mode);
      form.append("startAt", new Date(startAt).toISOString());
      if (endAt) {
        form.append("endAt", new Date(endAt).toISOString());
      }
      if (durationMinutes) {
        form.append("durationMinutes", String(durationMinutes));
      }
      if (mode === "SPEED") {
        form.append("penaltyMinutes", String(penaltyMinutes));
      }
      if (password.trim()) {
        form.append("password", password.trim());
      }
      form.append("pdf", pdfFile!);
      form.append("docx", docxFile!);

      const result = await apiFetchForm<{ id: string }>("/api/duels", form);
      navigate(`/duel/${result.id}`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="container">
      <div className="title-row">
        <h2>创建 duel</h2>
        <button className="btn secondary" onClick={() => navigate("/")}>Back</button>
      </div>
      <div className="card">
        <div className="grid-two">
          <label>
            房间名
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            进入密码（留空则公开）
            <input
              className="input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
        </div>
        <div className="grid-two" style={{ marginTop: 16 }}>
          <label>
            题目 PDF
            <input
              type="file"
              accept="application/pdf"
              onChange={(e) => setPdfFile(e.target.files?.[0] ?? null)}
            />
          </label>
          <label>
            答案 DOCX
            <input
              type="file"
              accept="application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={(e) => setDocxFile(e.target.files?.[0] ?? null)}
            />
          </label>
        </div>
        <div className="grid-two" style={{ marginTop: 16 }}>
          <label>
            模式
            <select className="input" value={mode} onChange={(e) => setMode(e.target.value as "TIMED" | "SPEED")}>
              <option value="TIMED">定时模式</option>
              <option value="SPEED">竞速模式</option>
            </select>
          </label>
          {mode === "SPEED" && (
            <label>
              罚时 (min)
              <input
                className="input"
                type="number"
                min={1}
                max={30}
                value={penaltyMinutes}
                onChange={(e) => setPenaltyMinutes(Number(e.target.value))}
              />
            </label>
          )}
        </div>
        <div className="grid-two" style={{ marginTop: 16 }}>
          <label>
            开始时间
            <input
              className="input"
              type="datetime-local"
              value={startAt}
              onChange={(e) => updateStart(e.target.value)}
            />
          </label>
          <label>
            结束时间
            <input
              className="input"
              type="datetime-local"
              value={endAt}
              onChange={(e) => updateEnd(e.target.value)}
            />
          </label>
          <label>
            持续时间 (min)
            <input
              className="input"
              type="number"
              min={1}
              max={1440}
              value={durationMinutes}
              onChange={(e) => updateDuration(e.target.value)}
            />
          </label>
        </div>
        {error && <div style={{ color: "var(--bad)", marginTop: 12 }}>{error}</div>}
        <div style={{ marginTop: 20 }}>
          <button className="btn" onClick={handleSubmit} disabled={!canSubmit || loading}>
            {loading ? "Creating..." : "创建 duel"}
          </button>
        </div>
      </div>
    </main>
  );
}

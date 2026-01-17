import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import ReactMarkdown from "react-markdown";
import { apiFetch, API_BASE } from "../api";
import { socket } from "../socket";
import { useAuth } from "../auth";

type DuelDetail = {
  duel: {
    id: string;
    name: string;
    creatorId: string;
    creator: string;
    mode: "TIMED" | "SPEED";
    status: "PREPARING" | "READY" | "RUNNING" | "ENDED";
    startAt: string;
    endAt: string;
    durationMinutes: number;
    penaltyMinutes: number;
    hasPassword: boolean;
  };
  participant: { status: "ACTIVE" | "EXITED"; hasSubmitted: boolean } | null;
  outline: { questionNumber: number; blankCount: number }[];
};

type CardData = {
  targetUserId: string;
  isSelf: boolean;
  canSubmit: boolean;
  showInputs: boolean;
  statusLabels: Record<string, string>;
  questionMeta?: {
    questionNumber: number;
    wrongCount: number;
    solvedAtMinutes: number | null;
  }[];
  blanks: {
    questionNumber: number;
    blanks: {
      status: string;
      submittedContent: string | null;
      standardAnswer: string | null;
      inputType: "choice-single" | "choice-multi" | "text";
    }[];
  }[];
};

type Participant = { userId: string; username: string; status: "ACTIVE" | "EXITED" };

type LeaderboardRow = {
  userId: string;
  username: string;
  correctBlanks: number;
  solvedQuestions: number;
  totalTimeMinutes: number;
};

function InlineMarkdown({ text }: { text: string }) {
  const normalized = text.replace(/\r?\n+/g, " ");
  return (
    <ReactMarkdown
      skipHtml
      components={{
        p: "span",
        div: "span",
        ul: "span",
        ol: "span",
        li: ({ children }) => <span>{children} </span>,
        blockquote: "span",
        h1: "span",
        h2: "span",
        h3: "span",
        h4: "span",
        h5: "span",
        h6: "span",
        br: () => <span> </span>,
        code: ({ children }) => <code>{children}</code>,
        a: ({ children, href }) => (
          <a href={href} target="_blank" rel="noreferrer">
            {children}
          </a>
        )
      }}
    >
      {normalized}
    </ReactMarkdown>
  );
}

function SpeedLabel({
  questionNumber,
  meta
}: {
  questionNumber: number;
  meta?: { wrongCount: number; solvedAtMinutes: number | null };
}) {
  const showTime = Boolean(meta && meta.solvedAtMinutes !== null);
  const showPenalty = Boolean(meta && (meta.wrongCount > 0 || showTime));
  const penaltyText = showPenalty
    ? `${showTime ? "+" : "-"}${meta?.wrongCount ?? 0}`
    : "";
  return (
    <span className="speed-tag">
      #{questionNumber}
      {showTime && <span className="speed-sup">{meta?.solvedAtMinutes}</span>}
      {showPenalty && <span className="speed-sub">{penaltyText}</span>}
    </span>
  );
}

function formatDuration(ms: number) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

export default function DuelPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [detail, setDetail] = useState<DuelDetail | null>(null);
  const [card, setCard] = useState<CardData | null>(null);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardRow[]>([]);
  const [targetUserId, setTargetUserId] = useState<string | null>(null);
  const [joinPassword, setJoinPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [leaderboardError, setLeaderboardError] = useState<string | null>(null);
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [tick, setTick] = useState(Date.now());
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [isTopbarHidden, setIsTopbarHidden] = useState(false);
  const submitRef = useRef<HTMLDivElement | null>(null);
  const scrollPositions = useRef({ submit: 0 });

  const fetchDetail = async () => {
    if (!id) return;
    const data = await apiFetch<DuelDetail>(`/api/duels/${id}`);
    setDetail(data);
    if (data.participant && !targetUserId) {
      setTargetUserId(user?.id ?? null);
    }
  };

  const fetchCard = async (targetId: string) => {
    if (!id) return;
    const data = await apiFetch<CardData>(`/api/duels/${id}/card?userId=${targetId}`);
    setCard(data);
  };

  const fetchParticipants = async () => {
    if (!id) return;
    const data = await apiFetch<Participant[]>(`/api/duels/${id}/participants`);
    setParticipants(data);
  };

  const fetchLeaderboard = async () => {
    if (!id) return;
    try {
      const data = await apiFetch<LeaderboardRow[]>(`/api/duels/${id}/leaderboard`);
      setLeaderboard(data);
      setLeaderboardError(null);
    } catch (err) {
      setLeaderboard([]);
      setLeaderboardError((err as Error).message);
    }
  };

  const refreshAll = async () => {
    await fetchDetail();
    if (targetUserId) {
      await fetchCard(targetUserId);
    }
    await fetchParticipants();
    await fetchLeaderboard();
  };

  useEffect(() => {
    fetchDetail();
  }, [id]);

  useEffect(() => {
    if (!detail?.duel?.id) return;
    fetchParticipants();
    fetchLeaderboard();
    if (targetUserId) {
      fetchCard(targetUserId);
    }
  }, [detail?.duel?.id, detail?.duel?.status, targetUserId]);

  useEffect(() => {
    const timer = setInterval(() => setTick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!detail?.duel) return;
    socket.connect();
    socket.emit("join-duel", detail.duel.id);
    const handler = () => refreshAll();
    socket.on("duel-update", handler);
    return () => {
      socket.emit("leave-duel", detail.duel.id);
      socket.off("duel-update", handler);
    };
  }, [detail?.duel?.id, targetUserId]);

  useEffect(() => {
    if (targetUserId) {
      fetchCard(targetUserId);
    }
  }, [targetUserId]);

  useEffect(() => {
    if (!detail?.duel || !detail.participant) return;
    if (detail.duel.status !== "RUNNING" && detail.duel.status !== "ENDED") {
      setPdfUrl((prev) => {
        if (prev) {
          URL.revokeObjectURL(prev);
        }
        return null;
      });
      return;
    }

    let active = true;
    let objectUrl: string | null = null;
    setPdfError(null);

    fetch(`${API_BASE}/api/duels/${detail.duel.id}/pdf`, { credentials: "include" })
      .then((res) => {
        if (!res.ok) {
          throw new Error("PDF 加载失败");
        }
        return res.blob();
      })
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setPdfUrl((prev) => {
          if (prev) {
            URL.revokeObjectURL(prev);
          }
          return objectUrl;
        });
      })
      .catch((err) => {
        if (!active) return;
        setPdfError((err as Error).message);
      });

    return () => {
      active = false;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [detail?.duel?.id, detail?.duel?.status, detail?.participant?.status]);

  useEffect(() => {
    const body = document.body;
    if (isTopbarHidden) {
      body.classList.add("hide-topbar");
    } else {
      body.classList.remove("hide-topbar");
    }
    return () => {
      body.classList.remove("hide-topbar");
    };
  }, [isTopbarHidden]);

  useLayoutEffect(() => {
    if (submitRef.current) {
      submitRef.current.scrollTop = scrollPositions.current.submit;
    }
  }, [card, participants, targetUserId]);

  const handleJoin = async () => {
    if (!id) return;
    setError(null);
    try {
      await apiFetch(`/api/duels/${id}/join`, {
        method: "POST",
        body: JSON.stringify(joinPassword ? { password: joinPassword } : {})
      });
      await refreshAll();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleExit = async () => {
    if (!id) return;
    await apiFetch(`/api/duels/${id}/exit`, { method: "POST" });
    await refreshAll();
  };

  const handleSubmitBlank = async (questionNumber: number, blankIndex: number) => {
    if (!id) return;
    const key = `${questionNumber}-${blankIndex}`;
    const content = inputs[key];
    if (!content) return;
    setError(null);
    try {
      await apiFetch(`/api/duels/${id}/submit`, {
        method: "POST",
        body: JSON.stringify({ questionNumber, blankIndex, content })
      });
      await fetchCard(targetUserId ?? "");
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleSubmitQuestion = async (questionNumber: number) => {
    const question = card?.blanks.find((item) => item.questionNumber === questionNumber);
    if (!question) return;
    for (let index = 0; index < question.blanks.length; index += 1) {
      const blank = question.blanks[index];
      const key = `${questionNumber}-${index}`;
      const content = inputs[key];
      if (!content) continue;
      if (["CORRECT", "SUBMITTED", "JUDGING"].includes(blank.status)) continue;
      await handleSubmitBlank(questionNumber, index);
    }
  };

  const toggleChoice = (key: string, option: string, isMulti: boolean) => {
    setInputs((prev) => {
      const current = prev[key] ?? "";
      const letters = current.toUpperCase().match(/[ABCD]/g) ?? [];
      const set = new Set(letters);
      if (isMulti) {
        if (set.has(option)) {
          set.delete(option);
        } else {
          set.add(option);
        }
      } else {
        if (set.has(option)) {
          set.clear();
        } else {
          set.clear();
          set.add(option);
        }
      }
      const next = Array.from(set).sort().join("");
      return { ...prev, [key]: next };
    });
  };

  const duel = detail?.duel;
  const participant = detail?.participant;
  const canViewLeaderboard = duel
    ? duel.status === "ENDED" ||
      (participant
        ? duel.mode === "SPEED" || participant.status === "EXITED"
        : false)
    : false;
  const canSwitchOthers = participant
    ? duel!.mode === "SPEED" || duel!.status === "ENDED" || participant.status === "EXITED"
    : false;
  const canDelete = Boolean(user && duel && (user.role === "ADMIN" || duel.creatorId === user.id));

  useEffect(() => {
    if (!participant) return;
    if (!canViewLeaderboard && leaderboardError === null) {
      setLeaderboardError("当前模式不可查看排行榜");
    }
  }, [participant, canViewLeaderboard, leaderboardError]);

  if (!detail || !duel) {
    return <main className="container">Loading...</main>;
  }

  if (!participant) {
    return (
      <main className="container">
        <div className="card" style={{ maxWidth: 480 }}>
          <h2>{duel.name}</h2>
          {duel.hasPassword && (
            <input
              className="input"
              placeholder="房间密码"
              value={joinPassword}
              onChange={(e) => setJoinPassword(e.target.value)}
            />
          )}
          {error && <div style={{ color: "var(--bad)", marginTop: 8 }}>{error}</div>}
          <button className="btn" style={{ marginTop: 12 }} onClick={handleJoin}>
            进入 duel
          </button>
        </div>
      </main>
    );
  }

  const startTime = new Date(duel.startAt).getTime();
  const endTime = new Date(duel.endAt).getTime();
  const duration = Math.max(1, endTime - startTime);
  const elapsed = Math.min(Math.max(tick - startTime, 0), duration);
  const remaining = Math.max(endTime - tick, 0);
  const progress = Math.min(1, elapsed / duration);
  const hue = Math.round(120 - 120 * progress);
  const ringColor = `hsl(${hue} 60% 45%)`;

  const myRow = leaderboard.find((row) => row.userId === user?.id);

  return (
    <div className="duel-layout">
      <section className="pdf-shell">
        {duel.status === "RUNNING" || duel.status === "ENDED" ? (
          pdfUrl ? (
            <iframe title="pdf" src={pdfUrl} />
          ) : (
            <div style={{ padding: 24 }}>{pdfError ? pdfError : "PDF 加载中..."}</div>
          )
        ) : (
          <div style={{ padding: 24 }}>比赛尚未开始</div>
        )}
      </section>
      <aside className="info-box">
        <div className="panel">
          <div className="info-header">
            <div>
              <div className="info-title">{duel.name}</div>
              <div className="badge-inline">
                {duel.mode === "TIMED" ? "定时模式" : `竞速模式(${duel.penaltyMinutes}min)`}
              </div>
              <div className="badge-inline">创建者: {duel.creator}</div>
            </div>
            <div className="info-times">
              <div>开始: {new Date(duel.startAt).toLocaleString()}</div>
              <div>结束: {new Date(duel.endAt).toLocaleString()}</div>
              <div>总时长: {duel.durationMinutes} min</div>
            </div>
          </div>
          <div
            style={{
              marginTop: 12,
              display: "flex",
              alignItems: "center",
              gap: 12
            }}
          >
            <div
              className="time-ring"
              style={{
                background: `conic-gradient(${ringColor} ${progress * 360}deg, #e6e9ef 0deg)`
              }}
            >
              <div className="time-ring-inner">{formatDuration(remaining)}</div>
            </div>
            <div>
              <div>已用时: {formatDuration(elapsed)}</div>
              {duel.mode === "SPEED" && myRow && <div>总耗时: {myRow.totalTimeMinutes} min</div>}
            </div>
          </div>
          <div className="info-actions">
            <button className="btn small secondary" onClick={() => navigate("/")}>返回主页</button>
            <button
              className="btn small secondary"
              onClick={() => setIsTopbarHidden((prev) => !prev)}
            >
              {isTopbarHidden ? "显示顶栏" : "隐藏顶栏"}
            </button>
            <a className="btn small secondary" href={`${API_BASE}/api/duels/${duel.id}/pdf`}>
              PDF
            </a>
            {(duel.status === "ENDED" || participant.status === "EXITED") && (
              <a className="btn small secondary" href={`${API_BASE}/api/duels/${duel.id}/docx`}>
                DOCX
              </a>
            )}
            <button
              className="btn small"
              disabled={participant.status === "EXITED" || duel.status === "ENDED"}
              onClick={async () => {
                const confirmMessage =
                  duel.mode === "TIMED" ? "确认提交全部并退出？" : "确认退出 duel？";
                if (!window.confirm(confirmMessage)) return;
                if (duel.mode === "TIMED") {
                  for (const question of card?.blanks ?? []) {
                    for (let index = 0; index < question.blanks.length; index += 1) {
                      const key = `${question.questionNumber}-${index}`;
                      const content = inputs[key];
                      if (!content) continue;
                      if (["CORRECT", "SUBMITTED", "JUDGING"].includes(question.blanks[index].status)) {
                        continue;
                      }
                      await handleSubmitBlank(question.questionNumber, index);
                    }
                  }
                }
                await handleExit();
              }}
            >
              {participant.status === "EXITED" || duel.status === "ENDED"
                ? "已退出"
                : duel.mode === "TIMED"
                ? "提交并退出"
                : "退出 duel"}
            </button>
            {canDelete && (
              <button
                className="btn small danger"
                onClick={async () => {
                  if (!window.confirm("确认删除该 duel？")) return;
                  await apiFetch(`/api/duels/${duel.id}`, { method: "DELETE" });
                  navigate("/");
                }}
              >
                删除 duel
              </button>
            )}
          </div>
        </div>
        <div className="panel panel-right" style={{ flex: 1 }}>
          <div className="section-title">提交区</div>
          <div
            className="panel-scroll submit-scroll"
            ref={submitRef}
            onScroll={(event) => {
              scrollPositions.current.submit = event.currentTarget.scrollTop;
            }}
          >
            {card ? (
              <div>
                {canSwitchOthers && participants.length > 0 && (
                  <select
                    className="input"
                    value={targetUserId ?? ""}
                    onChange={(e) => setTargetUserId(e.target.value)}
                  >
                    {participants.map((p) => (
                      <option key={p.userId} value={p.userId}>
                        {p.username}{p.userId === user?.id ? " (我)" : ""}
                      </option>
                    ))}
                  </select>
                )}
                {error && <div style={{ color: "var(--bad)", marginTop: 8 }}>{error}</div>}
                {card.blanks.map((question) => (
                  <div key={question.questionNumber} style={{ marginTop: 12 }}>
                    {question.blanks.length > 1 && (
                      <div style={{ display: "flex", justifyContent: "space-between" }}>
                        <div style={{ fontWeight: 600 }}>
                          {duel.mode === "SPEED" ? (
                            <SpeedLabel
                              questionNumber={question.questionNumber}
                              meta={card.questionMeta?.find(
                                (meta) => meta.questionNumber === question.questionNumber
                              )}
                            />
                          ) : (
                            `题 ${question.questionNumber}`
                          )}
                        </div>
                        {card.showInputs && (
                          <button
                            className="btn ghost"
                            onClick={() => handleSubmitQuestion(question.questionNumber)}
                          >
                            提交整题
                          </button>
                        )}
                      </div>
                    )}
                    {question.blanks.map((blank, index) => {
                      const key = `${question.questionNumber}-${index}`;
                      const statusClass = blank.status.toLowerCase();
                      const hasSubmitted = Boolean(blank.submittedContent);
                      const isReadonly = !card.showInputs;
                      const hasStandard = Boolean(blank.standardAnswer && isReadonly);
                      const shouldSplit = hasStandard;
                      const canSubmitBlank =
                        card.canSubmit &&
                        card.showInputs &&
                        (duel.mode === "TIMED"
                          ? blank.status === "UNSUBMITTED"
                          : blank.status === "UNSUBMITTED" || blank.status === "WRONG");
                      const isChoice =
                        blank.inputType === "choice-single" || blank.inputType === "choice-multi";
                      const isMulti = blank.inputType === "choice-multi";
                      const label =
                        question.blanks.length > 1 ? `(${index + 1})` : `#${question.questionNumber}`;
                      const statusText = card.statusLabels?.[blank.status] ?? blank.status;
                      const gridTemplate =
                        question.blanks.length > 1
                          ? "30px 24px 1fr auto"
                          : "40px 24px 1fr auto";
                      const questionMeta = card.questionMeta?.find(
                        (meta) => meta.questionNumber === question.questionNumber
                      );
                      return (
                        <div
                          key={key}
                          className="answer-row"
                          style={{
                            gridTemplateColumns: gridTemplate
                          }}
                        >
                          <div>
                            {question.blanks.length > 1 ? (
                              label
                            ) : duel.mode === "SPEED" ? (
                              <SpeedLabel questionNumber={question.questionNumber} meta={questionMeta} />
                            ) : (
                              label
                            )}
                          </div>
                          <div className="status-cell">
                            <span className={`status-dot ${statusClass}`} title={statusText}></span>
                          </div>
                          <div
                            className={`answer-input${isReadonly ? " readonly" : ""}${
                              shouldSplit ? " split" : ""
                            }`}
                          >
                            {hasSubmitted && (
                              <span className="submitted-preview" title={blank.submittedContent}>
                                <InlineMarkdown text={blank.submittedContent ?? ""} />
                              </span>
                            )}
                            {hasStandard && !hasSubmitted && (
                              <span className="submitted-preview placeholder" aria-hidden="true"></span>
                            )}
                            {hasStandard && (
                              <span className="answer-key" title={blank.standardAnswer}>
                                <InlineMarkdown text={blank.standardAnswer ?? ""} />
                              </span>
                            )}
                            {card.showInputs &&
                              (isChoice ? (
                                <div className="choice-group">
                                  {"ABCD".split("").map((option) => {
                                    const selected = (inputs[key] ?? "").toUpperCase().includes(option);
                                    return (
                                      <button
                                        key={option}
                                        type="button"
                                        className={`choice-dot ${selected ? "active" : ""}`}
                                        onClick={() => toggleChoice(key, option, isMulti)}
                                      >
                                        {option}
                                      </button>
                                    );
                                  })}
                                </div>
                              ) : (
                                <input
                                  className="input"
                                  value={inputs[key] || ""}
                                  onChange={(e) =>
                                    setInputs((prev) => ({ ...prev, [key]: e.target.value }))
                                  }
                                />
                              ))}
                          </div>
                          {canSubmitBlank && (
                            <button
                              className="btn btn-icon"
                              aria-label="提交"
                              onClick={() => handleSubmitBlank(question.questionNumber, index)}
                            >
                              &gt;
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            ) : (
              <div>Loading...</div>
            )}
          </div>
          <div className="section-title">排行榜</div>
          <div className="leaderboard-list">
            {canViewLeaderboard ? (
              <>
                {leaderboard.length === 0 && <div>暂无排行</div>}
                {leaderboard.map((row, index) => (
                  <div key={row.userId} className="leaderboard-row">
                    <div className="leader-rank">{index + 1}</div>
                    <div>{row.username}</div>
                    <div>
                      {duel.mode === "SPEED"
                        ? `${row.solvedQuestions} 题`
                        : `${row.correctBlanks} 空`}
                    </div>
                    <div>{duel.mode === "SPEED" ? `${row.totalTimeMinutes} min` : ""}</div>
                  </div>
                ))}
              </>
            ) : (
              <div>{leaderboardError ?? "当前模式不可查看排行榜"}</div>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}

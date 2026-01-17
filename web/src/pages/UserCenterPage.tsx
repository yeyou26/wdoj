import { useEffect, useState } from "react";
import { apiFetch } from "../api";
import { useAuth } from "../auth";

type Config = {
  submissionLimitPerMinute: number;
  maxContentLength: number;
  statusLabelUnsubmitted: string;
  statusLabelSubmitted: string;
  statusLabelJudging: string;
  statusLabelCorrect: string;
  statusLabelWrong: string;
};

export default function UserCenterPage() {
  const { user, refresh } = useAuth();
  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [config, setConfig] = useState<Config | null>(null);
  const [configMessage, setConfigMessage] = useState<string | null>(null);

  const loadConfig = async () => {
    if (user?.role !== "ADMIN") return;
    const data = await apiFetch<Config>("/api/admin/config");
    setConfig(data);
  };

  useEffect(() => {
    loadConfig();
  }, [user?.role]);

  const changePassword = async () => {
    setMessage(null);
    await apiFetch("/api/auth/change-password", {
      method: "POST",
      body: JSON.stringify({ oldPassword, newPassword })
    });
    setOldPassword("");
    setNewPassword("");
    setMessage("Password updated");
    refresh();
  };

  const saveConfig = async () => {
    if (!config) return;
    setConfigMessage(null);
    const data = await apiFetch<Config>("/api/admin/config", {
      method: "PUT",
      body: JSON.stringify({
        submissionLimitPerMinute: config.submissionLimitPerMinute,
        maxContentLength: config.maxContentLength,
        statusLabelUnsubmitted: config.statusLabelUnsubmitted,
        statusLabelSubmitted: config.statusLabelSubmitted,
        statusLabelJudging: config.statusLabelJudging,
        statusLabelCorrect: config.statusLabelCorrect,
        statusLabelWrong: config.statusLabelWrong
      })
    });
    setConfig(data);
    setConfigMessage("Saved");
  };

  if (!user) {
    return null;
  }

  return (
    <main className="container">
      <div className="title-row">
        <h2>用户中心</h2>
      </div>
      <div className="card" style={{ maxWidth: 520 }}>
        <div style={{ fontWeight: 600 }}>用户名: {user.username}</div>
        <div style={{ marginTop: 16 }}>
          <div style={{ fontWeight: 600, marginBottom: 8 }}>修改密码</div>
          <input
            className="input"
            type="password"
            placeholder="旧密码"
            value={oldPassword}
            onChange={(e) => setOldPassword(e.target.value)}
          />
          <input
            className="input"
            type="password"
            placeholder="新密码"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            style={{ marginTop: 8 }}
          />
          {message && <div style={{ color: "var(--ok)", marginTop: 8 }}>{message}</div>}
          <button className="btn" style={{ marginTop: 12 }} onClick={changePassword}>
            更新密码
          </button>
        </div>
      </div>

      {user.role === "ADMIN" && (
        <div className="card" style={{ marginTop: 24, maxWidth: 520 }}>
          <div style={{ fontWeight: 600, marginBottom: 8 }}>管理员配置</div>
          {config ? (
            <>
              <label>
                每分钟提交次数
                <input
                  className="input"
                  type="number"
                  min={1}
                  max={600}
                  value={config.submissionLimitPerMinute}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      submissionLimitPerMinute: Number(e.target.value)
                    })
                  }
                />
              </label>
              <label style={{ marginTop: 8 }}>
                提交内容上限 (字符)
                <input
                  className="input"
                  type="number"
                  min={50}
                  max={5000}
                  value={config.maxContentLength}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      maxContentLength: Number(e.target.value)
                    })
                  }
                />
              </label>
              <div style={{ marginTop: 12, fontWeight: 600 }}>状态文字</div>
              <div className="grid-two" style={{ marginTop: 8 }}>
                <label>
                  未提交
                  <input
                    className="input"
                    value={config.statusLabelUnsubmitted}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        statusLabelUnsubmitted: e.target.value
                      })
                    }
                  />
                </label>
                <label>
                  已提交
                  <input
                    className="input"
                    value={config.statusLabelSubmitted}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        statusLabelSubmitted: e.target.value
                      })
                    }
                  />
                </label>
                <label>
                  判题中
                  <input
                    className="input"
                    value={config.statusLabelJudging}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        statusLabelJudging: e.target.value
                      })
                    }
                  />
                </label>
                <label>
                  正确
                  <input
                    className="input"
                    value={config.statusLabelCorrect}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        statusLabelCorrect: e.target.value
                      })
                    }
                  />
                </label>
                <label>
                  错误
                  <input
                    className="input"
                    value={config.statusLabelWrong}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        statusLabelWrong: e.target.value
                      })
                    }
                  />
                </label>
              </div>
              {configMessage && <div style={{ color: "var(--ok)", marginTop: 8 }}>{configMessage}</div>}
              <button className="btn" style={{ marginTop: 12 }} onClick={saveConfig}>
                保存配置
              </button>
            </>
          ) : (
            <div>Loading...</div>
          )}
        </div>
      )}
    </main>
  );
}

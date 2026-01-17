import { useState } from "react";
import { useAuth } from "../auth";

export default function AuthPage() {
  const { login, register } = useAuth();
  const [tab, setTab] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async () => {
    setLoading(true);
    setError(null);
    try {
      if (tab === "login") {
        await login(username, password);
      } else {
        await register(username, password);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="container">
      <div className="card fade-in" style={{ maxWidth: 420, margin: "80px auto" }}>
        <h2 style={{ marginTop: 0 }}>whk duel online judge</h2>
        <div className="tab-row">
          <button className={`tab ${tab === "login" ? "active" : ""}`} onClick={() => setTab("login")}>
            Login
          </button>
          <button
            className={`tab ${tab === "register" ? "active" : ""}`}
            onClick={() => setTab("register")}
          >
            Register
          </button>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <input
            className="input"
            placeholder="Username"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
          />
          <input
            className="input"
            type="password"
            placeholder="Password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          {error && <div style={{ color: "var(--bad)" }}>{error}</div>}
          <button className="btn" onClick={handleSubmit} disabled={loading}>
            {loading ? "Please wait..." : tab === "login" ? "Login" : "Create account"}
          </button>
        </div>
      </div>
    </div>
  );
}
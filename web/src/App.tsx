import { Routes, Route, Navigate, Link } from "react-router-dom";
import { AuthProvider, useAuth } from "./auth";
import HomePage from "./pages/HomePage";
import CreateDuelPage from "./pages/CreateDuelPage";
import DuelPage from "./pages/DuelPage";
import UserCenterPage from "./pages/UserCenterPage";
import AuthPage from "./pages/AuthPage";

function Shell({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();

  if (!user) {
    return <AuthPage />;
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <Link className="brand" to="/">
          whk duel online judge
        </Link>
        <div style={{ display: "flex", gap: 16, alignItems: "center" }}>
          <a className="user-link" href="/user">
            {user.username}
          </a>
          <button className="btn secondary" onClick={logout}>
            Logout
          </button>
        </div>
      </header>
      {children}
    </div>
  );
}

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { loading, user } = useAuth();
  if (loading) {
    return <div className="container">Loading...</div>;
  }
  if (!user) {
    return <AuthPage />;
  }
  return <>{children}</>;
}

function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route
          path="/"
          element={
            <RequireAuth>
              <Shell>
                <HomePage />
              </Shell>
            </RequireAuth>
          }
        />
        <Route
          path="/create"
          element={
            <RequireAuth>
              <Shell>
                <CreateDuelPage />
              </Shell>
            </RequireAuth>
          }
        />
        <Route
          path="/duel/:id"
          element={
            <RequireAuth>
              <Shell>
                <DuelPage />
              </Shell>
            </RequireAuth>
          }
        />
        <Route
          path="/user"
          element={
            <RequireAuth>
              <Shell>
                <UserCenterPage />
              </Shell>
            </RequireAuth>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AuthProvider>
  );
}

export default App;

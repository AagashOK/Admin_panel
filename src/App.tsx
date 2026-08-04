import { useState, useEffect } from "react";
import AdminDashboard from "./Pages/adminSections/AdminDashboard";
import AdminLogin from "./Pages/AdminLogin";
import { setAdminHeaders, clearAdminHeaders } from "./lib/supabaseClient";

type AdminUser = {
  name: string;
  role: string;
};

function App() {
  const [adminUser, setAdminUser] = useState<AdminUser | null>(() => {
    try {
      const saved = localStorage.getItem("admin_user");
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    if (adminUser) {
      setAdminHeaders(adminUser.name, adminUser.role);
      localStorage.setItem("admin_user", JSON.stringify(adminUser));
    } else {
      clearAdminHeaders();
      localStorage.removeItem("admin_user");
    }
  }, [adminUser]);

  return adminUser ? (
    <AdminDashboard adminUser={adminUser} onLogout={() => setAdminUser(null)} />
  ) : (
    <AdminLogin onLogin={(user) => setAdminUser(user)} />
  );
}

export default App;

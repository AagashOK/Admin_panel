import { useState } from "react";
import AdminDashboard from "./Pages/adminSections/AdminDashboard";
import AdminLogin from "./Pages/AdminLogin";

function App() {
  const [isLoggedIn, setIsLoggedIn] = useState(false);

  return isLoggedIn ? (
    <AdminDashboard onLogout={() => setIsLoggedIn(false)} />
  ) : (
    <AdminLogin onLogin={() => setIsLoggedIn(true)} />
  );
}

export default App;

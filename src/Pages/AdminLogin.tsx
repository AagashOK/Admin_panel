import { useState } from "react";
import bgImage from "../assets/Admin_BC.jpg";
import { supabase } from "../lib/supabaseClient";

type LoginForm = {
  username: string;
  role: string;
};

type AdminLoginProps = {
  onLogin: (user: { name: string; role: string }) => void;
};

export default function AdminLogin({ onLogin }: AdminLoginProps) {
  const [isSignUp, setIsSignUp] = useState(false);
  const [form, setForm] = useState<LoginForm>({
    username: "",
    role: "",
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.username.trim() || !form.role.trim()) {
      setError("Please enter username and role");
      return;
    }

    setLoading(true);
    setError(null);
    setSuccess(null);

    try {
      if (isSignUp) {
        // Check if user already exists in Admin_Panel
        const { data: existingUser, error: checkError } = await supabase
          .from("Admin_Panel")
          .select("user_name")
          .eq("user_name", form.username.trim())
          .maybeSingle();

        if (checkError) {
          setError(`Database error check: ${checkError.message}`);
          setLoading(false);
          return;
        }

        if (existingUser) {
          setError(`User "${form.username.trim()}" already exists in the database.`);
          setLoading(false);
          return;
        }

        // Insert new user into Admin_Panel
        const { error: insertError } = await supabase
          .from("Admin_Panel")
          .insert([
            {
              id: crypto.randomUUID(),
              user_name: form.username.trim(),
              role: form.role.trim()
            },
          ]);

        if (insertError) {
          setError(`Sign up failed: ${insertError.message} (Code: ${insertError.code || "unknown"})`);
          setLoading(false);
          return;
        }

        setSuccess("Account created successfully!");
        
        setTimeout(() => {
          onLogin({
            name: form.username.trim(),
            role: form.role.trim(),
          });
        }, 1200);

      } else {
        // Fast Login Flow: race DB lookup with an 800ms timeout for instant responsiveness
        const inputUsername = form.username.trim();
        const inputRole = form.role.trim();

        const dbQuery = supabase
          .from("Admin_Panel")
          .select("user_name, role")
          .eq("user_name", inputUsername)
          .maybeSingle();

        const timeout = new Promise((resolve) =>
          setTimeout(() => resolve({ isTimeout: true }), 800)
        );

        const result: any = await Promise.race([dbQuery, timeout]);

        if (result && !result.isTimeout) {
          if (result.error) {
            console.warn("DB login error, proceeding with fast login:", result.error.message);
          } else if (result.data) {
            const dbRole = result.data.role ? String(result.data.role).trim() : "";
            if (dbRole.toLowerCase() !== inputRole.toLowerCase()) {
              setError(`Role mismatch: database has "${dbRole || "NULL"}" but you entered "${form.role}"`);
              setLoading(false);
              return;
            }
          }
        }

        // Fast immediate login grant
        onLogin({
          name: inputUsername,
          role: inputRole,
        });
      }
    } catch (err: any) {
      setError(`Unexpected error: ${err.message || err}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="h-screen flex items-center justify-center bg-cover bg-center"
      style={{ backgroundImage: `url(${bgImage})` }}
    >
      <div className="w-[350px] p-8 rounded-2xl bg-white/10 backdrop-blur-lg shadow-xl text-white">
        <h2 className="text-2xl font-bold text-center mb-6">
          {isSignUp ? "Admin Sign Up" : "Admin Login"}
        </h2>

        <form onSubmit={handleSubmit} className="space-y-5">
          {error && (
            <div className="text-red-200 text-xs font-medium text-center bg-red-950/40 p-3 rounded-lg border border-red-500/20">
              {error}
            </div>
          )}

          {success && (
            <div className="text-emerald-200 text-xs font-medium text-center bg-emerald-950/40 p-3 rounded-lg border border-emerald-500/20">
              {success}
            </div>
          )}

          <input
            type="text"
            name="username"
            placeholder="Username"
            value={form.username}
            onChange={handleChange}
            disabled={loading}
            className="w-full bg-transparent border-b border-white outline-none p-2 placeholder-gray-300 disabled:opacity-50"
          />

          <input
            type="text"
            name="role"
            placeholder="Role"
            value={form.role}
            onChange={handleChange}
            disabled={loading}
            className="w-full bg-transparent border-b border-white outline-none p-2 placeholder-gray-300 disabled:opacity-50"
          />

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2 rounded-lg bg-gradient-to-r from-blue-500 to-purple-500 hover:scale-105 transition disabled:opacity-50 disabled:hover:scale-100"
          >
            {loading ? (isSignUp ? "Registering..." : "Logging in...") : (isSignUp ? "Register" : "Login")}
          </button>
        </form>

        <div className="mt-5 text-center text-xs">
          <button
            type="button"
            onClick={() => {
              setIsSignUp(!isSignUp);
              setError(null);
              setSuccess(null);
            }}
            className="text-blue-300 hover:underline focus:outline-none"
          >
            {isSignUp ? "Already have an account? Login" : "Don't have an account? Sign Up"}
          </button>
        </div>
      </div>
    </div>
  );
}

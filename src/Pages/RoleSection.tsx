import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabaseClient";

type UserRow = {
  id: string;
  name: string;
  role: string | null;
};

export default function RoleSection() {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editingRole, setEditingRole] = useState<string>("");
  const [savingUserId, setSavingUserId] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);

  const fetchUsers = async () => {
    setLoading(true);
    setError(null);
    const { data, error: fetchError } = await supabase
      .from("users")
      .select("id, name, role")
      .order("name", { ascending: true });

    if (fetchError) {
      setError(fetchError.message);
      setUsers([]);
    } else {
      setUsers((data as UserRow[]) ?? []);
    }
    setLoading(false);
  };

  useEffect(() => {
    void fetchUsers();
  }, []);

  const filteredUsers = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return users.filter(
      (user) =>
        user.name?.toLowerCase().includes(term) ||
        user.id?.toLowerCase().includes(term)
    );
  }, [users, searchTerm]);

  const handleEditClick = (user: UserRow) => {
    setEditingUserId(user.id);
    setEditingRole(user.role ?? "");
  };

  const handleCancelClick = () => {
    setEditingUserId(null);
    setEditingRole("");
  };

  const handleSaveClick = async (userId: string) => {
    setSavingUserId(userId);
    setError(null);
    setSaveSuccess(null);

    const updatedRole = editingRole.trim() === "" ? null : editingRole.trim();

    const { error: updateError } = await supabase
      .from("users")
      .update({ role: updatedRole })
      .eq("id", userId);

    if (updateError) {
      setError(`Failed to update role: ${updateError.message}`);
    } else {
      setUsers((prevUsers) =>
        prevUsers.map((u) => (u.id === userId ? { ...u, role: updatedRole } : u))
      );
      setEditingUserId(null);
      setSaveSuccess("Role updated successfully!");
      setTimeout(() => setSaveSuccess(null), 3000);
    }
    setSavingUserId(null);
  };

  return (
    <>
      <header className="rounded-[2rem] border border-slate-200 bg-gradient-to-r from-white via-sky-50 to-cyan-50 p-6 shadow-[0_24px_70px_rgba(15,23,42,0.06)] lg:p-8">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.35em] text-sky-600">
            User Role Manager
          </p>
          <h2 className="mt-3 text-3xl font-bold text-slate-900 sm:text-4xl">
            Manage User Roles
          </h2>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-600 sm:text-base">
            Search for any user by ID or Name and update their role column in the <code>users</code> table to grant or revoke admin permissions.
          </p>
        </div>
      </header>

      <section className="mt-6">
        <article className="rounded-3xl border border-slate-200 bg-white p-6 shadow-[0_18px_40px_rgba(15,23,42,0.05)]">
          <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="w-full sm:max-w-md">
              <label className="block">
                <span className="text-sm font-semibold text-slate-700">
                  Search by ID or Name
                </span>
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Enter User ID or Name"
                  className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-800 outline-none transition focus:border-sky-400 focus:ring-4 focus:ring-sky-100"
                />
              </label>
            </div>
            {saveSuccess && (
              <div className="rounded-2xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 border border-emerald-200 animate-pulse">
                {saveSuccess}
              </div>
            )}
          </div>

          {error && (
            <div className="mb-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800 border border-rose-200">
              {error}
            </div>
          )}

          {loading ? (
            <p className="text-sm text-slate-500">Loading users...</p>
          ) : filteredUsers.length === 0 ? (
            <p className="text-sm text-slate-500">No users match your query.</p>
          ) : (
            <div className="rounded-2xl border border-slate-200 overflow-hidden">
              <table className="w-full table-fixed border-separate border-spacing-0 text-left text-sm">
                <thead>
                  <tr>
                    <th className="w-20 border-b border-slate-200 bg-slate-50 px-4 py-3 font-semibold text-slate-700">
                      Row
                    </th>
                    <th className="w-1/3 border-b border-slate-200 bg-slate-50 px-4 py-3 font-semibold text-slate-700">
                      User Name
                    </th>
                    <th className="w-1/3 border-b border-slate-200 bg-slate-50 px-4 py-3 font-semibold text-slate-700">
                      User ID
                    </th>
                    <th className="border-b border-slate-200 bg-slate-50 px-4 py-3 font-semibold text-slate-700">
                      Role
                    </th>
                    <th className="w-48 border-b border-slate-200 bg-slate-50 px-4 py-3 font-semibold text-slate-700">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.map((user, index) => {
                    const isEditing = editingUserId === user.id;
                    const isSaving = savingUserId === user.id;

                    return (
                      <tr key={user.id} className="hover:bg-slate-50/50">
                        <td className="border-b border-slate-100 px-4 py-3.5 text-slate-700">
                          {index + 1}
                        </td>
                        <td className="border-b border-slate-100 px-4 py-3.5 font-medium text-slate-800">
                          {user.name || "Unnamed"}
                        </td>
                        <td className="border-b border-slate-100 px-4 py-3.5 font-mono text-xs text-slate-500 break-all">
                          {user.id}
                        </td>
                        <td className="border-b border-slate-100 px-4 py-3.5">
                          {isEditing ? (
                            <select
                              value={editingRole}
                              onChange={(e) => setEditingRole(e.target.value)}
                              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm text-slate-800 outline-none transition focus:border-sky-400 focus:bg-white"
                            >
                              <option value="">(No Role / NULL)</option>
                              <option value="admin">admin</option>
                              <option value="editor">editor</option>
                              <option value="student">student</option>
                              <option value="teacher">teacher</option>
                            </select>
                          ) : user.role ? (
                            <span className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-wider ${
                              user.role.toLowerCase() === "admin"
                                ? "bg-sky-100 text-sky-800"
                                : user.role.toLowerCase() === "teacher"
                                ? "bg-violet-100 text-violet-800"
                                : "bg-emerald-100 text-emerald-800"
                            }`}>
                              {user.role}
                            </span>
                          ) : (
                            <span className="text-slate-400 italic">None</span>
                          )}
                        </td>
                        <td className="border-b border-slate-100 px-4 py-3.5">
                          {isEditing ? (
                            <div className="flex gap-2">
                              <button
                                type="button"
                                disabled={isSaving}
                                onClick={() => handleSaveClick(user.id)}
                                className="rounded-full bg-sky-600 px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.1em] text-white hover:bg-sky-700 transition disabled:bg-slate-300"
                              >
                                {isSaving ? "Saving..." : "Save"}
                              </button>
                              <button
                                type="button"
                                disabled={isSaving}
                                onClick={handleCancelClick}
                                className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.1em] text-slate-600 hover:bg-slate-50 transition"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleEditClick(user)}
                              className="rounded-full bg-slate-100 border border-slate-200 px-4 py-1.5 text-xs font-semibold uppercase tracking-[0.1em] text-slate-700 hover:bg-slate-200 transition"
                            >
                              Edit Role
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </article>
      </section>
    </>
  );
}

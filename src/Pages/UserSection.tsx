import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabaseClient";

type UserRow = Record<string, unknown>;

const preferredColumnOrder = [
  "id",
  "name",
  "gmail",
  "password",
  "avatar_url",
  "gender",
  "phone_number",
  "dob",
  "user_type",
  "district",
  "school_name",
  "school_type",
  "medium_of_education",
];

function formatColumnLabel(column: string) {
  return column
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function formatCellValue(value: unknown) {
  if (value === null || value === undefined || value === "") return "NULL";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

export default function UserSection() {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedUser, setSelectedUser] = useState<UserRow | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [genderFilter, setGenderFilter] = useState("all");
  const [districtFilter, setDistrictFilter] = useState("all");
  const [standardFilter, setStandardFilter] = useState("all");
  const [mediumFilter, setMediumFilter] = useState("all");
  const [schoolTypeFilter, setSchoolTypeFilter] = useState("all");

  useEffect(() => {
    let mounted = true;

    const fetchUsers = async () => {
      setLoading(true);
      setError(null);

      const { data, error: fetchError } = await supabase
        .from("users")
        .select("*")
        .order("name", { ascending: true });

      if (!mounted) return;

      if (fetchError) {
        setError(fetchError.message);
        setUsers([]);
      } else {
        setUsers((data as UserRow[]) ?? []);
      }

      setLoading(false);
    };

    void fetchUsers();

    return () => {
      mounted = false;
    };
  }, []);

  const tableColumns = useMemo(() => {
    if (!users.length) return [];

    const columns = new Set<string>();
    users.forEach((row) => {
      Object.keys(row).forEach((key) => columns.add(key));
    });

    const discoveredColumns = Array.from(columns);
    const prioritizedColumns = preferredColumnOrder.filter((column) =>
      columns.has(column),
    );
    const remainingColumns = discoveredColumns
      .filter((column) => !preferredColumnOrder.includes(column))
      .sort((first, second) => first.localeCompare(second));

    return [...prioritizedColumns, ...remainingColumns];
  }, [users]);

  const mainTableColumns = useMemo(
    () =>
      ["id", "name", "gmail"].filter((column) =>
        tableColumns.includes(column),
      ),
    [tableColumns],
  );

  const standardColumn = useMemo(() => {
    const knownStandardColumns = ["standard", "class", "grade"];
    return knownStandardColumns.find((column) => tableColumns.includes(column)) ?? null;
  }, [tableColumns]);

  const districtOptions = useMemo(() => {
    return Array.from(
      new Set(
        users
          .map((row) => String(row.district ?? "").trim())
          .filter(Boolean),
      ),
    ).sort((first, second) => first.localeCompare(second));
  }, [users]);

  const standardOptions = useMemo(() => {
    if (!standardColumn) return [];

    return Array.from(
      new Set(
        users
          .map((row) => String(row[standardColumn] ?? "").trim())
          .filter(Boolean),
      ),
    ).sort((first, second) => first.localeCompare(second, undefined, { numeric: true }));
  }, [standardColumn, users]);

  const mediumOptions = useMemo(() => {
    return Array.from(
      new Set(
        users
          .map((row) => String(row.medium_of_education ?? "").trim())
          .filter(Boolean),
      ),
    ).sort((first, second) => first.localeCompare(second));
  }, [users]);

  const schoolTypeOptions = useMemo(() => {
    return Array.from(
      new Set([
        "Government",
        "Private",
        "Aided",
        ...users
          .map((row) => String(row.school_type ?? "").trim())
          .filter(Boolean),
      ]),
    ).sort((first, second) => first.localeCompare(second));
  }, [users]);

  const filteredUsers = useMemo(() => {
    const normalizedSearch = searchTerm.trim().toLowerCase();

    return users.filter((row) => {
      const idValue = String(row.id ?? "").toLowerCase();
      const nameValue = String(row.name ?? "").toLowerCase();
      const gmailValue = String(row.gmail ?? "").toLowerCase();
      const genderValue = String(row.gender ?? "").trim().toLowerCase();
      const districtValue = String(row.district ?? "").trim().toLowerCase();
      const standardValue = standardColumn
        ? String(row[standardColumn] ?? "").trim().toLowerCase()
        : "";
      const mediumValue = String(row.medium_of_education ?? "")
        .trim()
        .toLowerCase();
      const schoolTypeValue = String(row.school_type ?? "").trim().toLowerCase();

      const matchesSearch =
        !normalizedSearch ||
        idValue.includes(normalizedSearch) ||
        nameValue.includes(normalizedSearch) ||
        gmailValue.includes(normalizedSearch);

      const matchesGender =
        genderFilter === "all" || genderValue === genderFilter.toLowerCase();
      const matchesDistrict =
        districtFilter === "all" || districtValue === districtFilter.toLowerCase();
      const matchesStandard =
        standardFilter === "all" || standardValue === standardFilter.toLowerCase();
      const matchesMedium =
        mediumFilter === "all" || mediumValue === mediumFilter.toLowerCase();
      const matchesSchoolType =
        schoolTypeFilter === "all" ||
        schoolTypeValue === schoolTypeFilter.toLowerCase();

      return (
        matchesSearch &&
        matchesGender &&
        matchesDistrict &&
        matchesStandard &&
        matchesMedium &&
        matchesSchoolType
      );
    });
  }, [
    users,
    searchTerm,
    genderFilter,
    districtFilter,
    standardFilter,
    mediumFilter,
    schoolTypeFilter,
    standardColumn,
  ]);

  return (
    <>
      <header className="rounded-[2rem] border border-slate-200 bg-gradient-to-r from-white via-sky-50 to-cyan-50 p-6 shadow-[0_24px_70px_rgba(15,23,42,0.06)] lg:p-8">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.35em] text-sky-600">
            User Section
          </p>
          <h2 className="mt-3 text-3xl font-bold text-slate-900 sm:text-4xl">
            User table data
          </h2>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-600 sm:text-base">
            Main page view shows row number, ID, name, and Gmail. Search by ID,
            name, or Gmail, and use the filters on the right to list matching users.
          </p>
        </div>
      </header>

      <section className="mt-6">
        <article className="rounded-3xl border border-slate-200 bg-white p-6 shadow-[0_18px_40px_rgba(15,23,42,0.05)]">
          <div className="mb-5 flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
            <div className="w-full xl:max-w-xl">
              <label className="block">
                <span className="text-sm font-semibold text-slate-700">
                  Search by ID, Name, or Gmail
                </span>
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(event) => setSearchTerm(event.target.value)}
                  placeholder="Enter ID, name, or Gmail"
                  className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-800 outline-none transition focus:border-sky-400 focus:ring-4 focus:ring-sky-100"
                />
              </label>
            </div>

            <div className="grid w-full gap-3 md:grid-cols-2 xl:max-w-6xl xl:grid-cols-5">
              <label className="block">
                <span className="text-sm font-semibold text-slate-700">Gender</span>
                <select
                  value={genderFilter}
                  onChange={(event) => setGenderFilter(event.target.value)}
                  className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-800 outline-none transition focus:border-sky-400 focus:ring-4 focus:ring-sky-100"
                >
                  <option value="all">All</option>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                </select>
              </label>

              <label className="block">
                <span className="text-sm font-semibold text-slate-700">District</span>
                <select
                  value={districtFilter}
                  onChange={(event) => setDistrictFilter(event.target.value)}
                  className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-800 outline-none transition focus:border-sky-400 focus:ring-4 focus:ring-sky-100"
                >
                  <option value="all">All</option>
                  {districtOptions.map((district) => (
                    <option key={district} value={district}>
                      {district}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="text-sm font-semibold text-slate-700">
                  {standardColumn ? formatColumnLabel(standardColumn) : "Standard"}
                </span>
                <select
                  value={standardFilter}
                  onChange={(event) => setStandardFilter(event.target.value)}
                  className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-800 outline-none transition focus:border-sky-400 focus:ring-4 focus:ring-sky-100"
                >
                  <option value="all">All</option>
                  {standardOptions.map((standard) => (
                    <option key={standard} value={standard}>
                      {standard}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="text-sm font-semibold text-slate-700">Medium</span>
                <select
                  value={mediumFilter}
                  onChange={(event) => setMediumFilter(event.target.value)}
                  className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-800 outline-none transition focus:border-sky-400 focus:ring-4 focus:ring-sky-100"
                >
                  <option value="all">All</option>
                  {mediumOptions.map((medium) => (
                    <option key={medium} value={medium}>
                      {medium}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="text-sm font-semibold text-slate-700">
                  School Type
                </span>
                <select
                  value={schoolTypeFilter}
                  onChange={(event) => setSchoolTypeFilter(event.target.value)}
                  className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-800 outline-none transition focus:border-sky-400 focus:ring-4 focus:ring-sky-100"
                >
                  <option value="all">All</option>
                  {schoolTypeOptions.map((schoolType) => (
                    <option key={schoolType} value={schoolType}>
                      {schoolType}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          {loading ? (
            <p className="text-sm text-slate-500">Loading users...</p>
          ) : error ? (
            <p className="text-sm text-rose-600">Failed to load users: {error}</p>
          ) : users.length === 0 ? (
            <p className="text-sm text-slate-500">No user records found.</p>
          ) : filteredUsers.length === 0 ? (
            <p className="text-sm text-slate-500">No users match that name.</p>
          ) : (
            <>
              <div className="rounded-2xl border border-slate-200">
                <table className="w-full table-fixed border-separate border-spacing-0 text-left text-sm">
                  <thead>
                    <tr>
                      <th className="w-20 border-b border-slate-200 bg-slate-50 px-4 py-3 font-semibold text-slate-700">
                        Row
                      </th>
                      {mainTableColumns.map((column) => (
                        <th
                          key={column}
                          className="border-b border-slate-200 bg-slate-50 px-4 py-3 font-semibold text-slate-700"
                        >
                          {formatColumnLabel(column)}
                        </th>
                      ))}
                      <th className="w-28 border-b border-slate-200 bg-slate-50 px-4 py-3 font-semibold text-slate-700">
                        View
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredUsers.map((row, rowIndex) => (
                      <tr key={(row.id as string) ?? String(rowIndex)}>
                        <td className="border-b border-slate-100 px-4 py-3 text-slate-700">
                          {rowIndex + 1}
                        </td>
                        {mainTableColumns.map((column) => (
                          <td
                            key={`${rowIndex}-${column}`}
                            className="border-b border-slate-100 px-4 py-3 text-slate-700"
                          >
                            <span className="block break-words">
                              {formatCellValue(row[column])}
                            </span>
                          </td>
                        ))}
                        <td className="border-b border-slate-100 px-4 py-3">
                          <button
                            type="button"
                            onClick={() => setSelectedUser(row)}
                            className="rounded-full bg-sky-600 px-4 py-2 text-xs font-semibold uppercase tracking-[0.2em] text-white transition hover:bg-sky-700"
                          >
                            View
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </article>
      </section>

      {selectedUser ? (
        <div className="fixed inset-0 z-50 bg-slate-900/45 p-3">
          <div className="flex h-[calc(100vh-24px)] w-full max-h-[calc(100vh-24px)] flex-col overflow-hidden rounded-[2rem] border border-slate-200 bg-white shadow-[0_24px_70px_rgba(15,23,42,0.22)]">
            <div className="flex flex-shrink-0 flex-col gap-3 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="text-sm font-semibold uppercase tracking-[0.28em] text-sky-600">
                  User Details
                </p>
                <h3 className="mt-2 text-xl font-bold text-slate-900 md:text-2xl">
                  {formatCellValue(selectedUser.name)}
                </h3>
                <p className="mt-1 text-sm text-slate-500">
                  ID: {formatCellValue(selectedUser.id)} | Complete data from{" "}
                  <code>public.users</code>
                </p>
              </div>

              <button
                type="button"
                onClick={() => setSelectedUser(null)}
                className="shrink-0 self-start rounded-full border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-50 sm:self-auto"
              >
                Close
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 pb-6">
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4 2xl:grid-cols-5">
                {tableColumns
                  .filter((column) => column !== "password" && column !== "password_hash")
                  .map((column) => (
                  <div
                    key={column}
                    className="rounded-2xl border border-slate-200 bg-slate-50 p-4"
                  >
                    <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-slate-400">
                      {formatColumnLabel(column)}
                    </p>
                    <p className="mt-2 break-words text-sm leading-6 text-slate-800 md:text-base">
                      {formatCellValue(selectedUser[column])}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

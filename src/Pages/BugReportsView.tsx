import { useCallback, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { supabase } from "../lib/supabaseClient";
type BugPriority = "High Priority" | "Medium Priority" | "Low Priority";
type BugWorkflowStatus = "Open" | "In Progress" | "Resolved";

type BugReport = {
  id: string;
  label: string;
  title: string;
  priority: BugPriority;
  module: string;
  moduleKey: string;
  reporter: string;
  status: BugWorkflowStatus;
  reportedAt: string;
  description: string;
  imageUrl: string;
};

type QuickAction = {
  id: string;
  label: string;
  summary: string;
  title: string;
  description: string;
  cards: Array<{ label: string; value: string }>;
  items: string[];
  icon: ReactNode;
};

type BugReportsViewProps = {
  action: QuickAction;
};

const getTextValue = (value: unknown): string => {
  if (typeof value !== "string") return "";
  return value.trim();
};

const normalizePriority = (value: unknown): BugPriority => {
  const normalized = getTextValue(value).toLowerCase();
  if (normalized.includes("high")) return "High Priority";
  if (normalized.includes("low")) return "Low Priority";
  return "Medium Priority";
};

const normalizeStatus = (value: unknown): BugWorkflowStatus => {
  const normalized = getTextValue(value).toLowerCase().replace(/[_-]/g, " ");
  if (normalized.includes("resolved") || normalized.includes("closed")) return "Resolved";
  if (normalized.includes("in progress") || normalized.includes("progress")) return "In Progress";
  return "Open";
};

const formatReportedAt = (value: unknown): string => {
  const dateValue = getTextValue(value);
  if (!dateValue) return "Not provided";
  const parsed = new Date(dateValue);
  if (Number.isNaN(parsed.getTime())) return dateValue;
  return parsed.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

const mapBugRow = (row: Record<string, unknown>, index: number): BugReport | null => {
  const id = getTextValue(row.id);
  if (!id) return null;

  const userId = getTextValue(row.user_id);
  const title =
    getTextValue(row.title) || getTextValue(row.bug_title) || `Untitled bug ${index + 1}`;
  const moduleName =
    getTextValue(row.category) || getTextValue(row.module) || getTextValue(row.type) || "General";
  const moduleKey = moduleName.toLowerCase().trim();
  const reporter =
    getTextValue(row.reporter) || getTextValue(row.reported_by) || userId || "Unknown reporter";
  const description =
    getTextValue(row.description) || getTextValue(row.details) || "No description provided.";
  const imageUrl = getTextValue(row.image_url) || getTextValue(row.imageUrl);

  return {
    id,
    label: `BUG-${String(index + 1).padStart(3, "0")}`,
    title,
    priority: normalizePriority(row.priority),
    module: moduleName,
    moduleKey,
    reporter,
    status: normalizeStatus(row.status),
    reportedAt: formatReportedAt(row.reported_at ?? row.created_at),
    description,
    imageUrl,
  };
};

export default function BugReportsView({ action }: BugReportsViewProps) {
  const [bugItems, setBugItems] = useState<BugReport[]>([]);
  const [selectedPriority, setSelectedPriority] = useState<"All" | BugPriority>("All");
  const [selectedStatusView, setSelectedStatusView] = useState<"All" | "In Progress" | "Resolved">(
    "All"
  );
  const [selectedCategoryKey, setSelectedCategoryKey] = useState<string>("all");
  const [selectedBugId, setSelectedBugId] = useState<string>("");
  const [isCategoryMenuOpen, setIsCategoryMenuOpen] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);
  const [isStatusSaving, setIsStatusSaving] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string>("");

  const loadBugItems = useCallback(async () => {
    setIsLoading(true);
    setLoadError("");

    const { data, error } = await supabase
      .from("bugs")
      .select("*")
      .order("reported_at", { ascending: false });

    if (error) {
      setLoadError(error.message || "Failed to fetch bugs.");
      setIsLoading(false);
      return;
    }

    const mapped = (data ?? [])
      .map((row, index) => mapBugRow(row as Record<string, unknown>, index))
      .filter((bug): bug is BugReport => bug !== null);

    setBugItems(mapped);
    setSelectedBugId((current) =>
      current && mapped.some((bug) => bug.id === current) ? current : ""
    );
    setIsLoading(false);
  }, []);

  useEffect(() => {
    loadBugItems();
  }, [loadBugItems]);

  useEffect(() => {
    const refresh = () => {
      loadBugItems();
    };

    const syncChannel = supabase
      .channel("admin-bugs-sync")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "bugs" },
        refresh
      )
      .subscribe();

    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);

    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
      supabase.removeChannel(syncChannel);
    };
  }, [loadBugItems]);

  const updateBugStatus = async (bugId: string, status: "In Progress" | "Resolved") => {
    setIsStatusSaving(true);
    const dbStatusValue = status === "In Progress" ? "In_Progress" : "Resolved";

    try {
      let { data, error } = await supabase
        .from("bugs")
        .update({ status: dbStatusValue })
        .eq("id", bugId)
        .select("id,status");

      if (error) {
        // Retry with space format if enum uses "In Progress"
        const retryResult = await supabase
          .from("bugs")
          .update({ status: status })
          .eq("id", bugId)
          .select("id,status");
        
        data = retryResult.data;
        error = retryResult.error;
      }

      if (error) {
        alert(`Failed to update bug status: ${error.message}`);
        return;
      }

      if (!data || data.length === 0) {
        alert("Status was not updated in database. Please check RLS update policy.");
        return;
      }

      setBugItems((current) =>
        current.map((bug) => (bug.id === bugId ? { ...bug, status } : bug))
      );
      setSelectedBugId(bugId);
    } finally {
      setIsStatusSaving(false);
    }
  };

  const deleteBug = async (bugId: string) => {
    const confirmed = window.confirm("Are you sure you want to delete this bug?");
    if (!confirmed) return;

    setIsDeleting(true);
    const { error } = await supabase.from("bugs").delete().eq("id", bugId);

    if (error) {
      alert(`Failed to delete bug: ${error.message}`);
      setIsDeleting(false);
      return;
    }

    setBugItems((current) => current.filter((bug) => bug.id !== bugId));
    setSelectedBugId((current) => (current === bugId ? "" : current));
    setIsDeleting(false);
  };

  const bugCategoryOptions = (() => {
    const bucket = new Map<string, { key: string; label: string; count: number }>();
    for (const bug of bugItems) {
      const key = bug.moduleKey || "general";
      const current = bucket.get(key);
      if (current) {
        current.count += 1;
      } else {
        bucket.set(key, { key, label: bug.module, count: 1 });
      }
    }

    return Array.from(bucket.values()).sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return a.label.localeCompare(b.label);
    });
  })();

  const selectedCategoryLabel =
    selectedCategoryKey === "all"
      ? "All Categories"
      : bugCategoryOptions.find((category) => category.key === selectedCategoryKey)?.label ??
        "All Categories";

  const topFiveCategoryOptions = bugCategoryOptions.slice(0, 5);

  const bugsForPriorityAndCategory = bugItems.filter((bug) => {
    const matchesPriority = selectedPriority === "All" || bug.priority === selectedPriority;
    const matchesCategory =
      selectedCategoryKey === "all" || bug.moduleKey === selectedCategoryKey;

    return matchesPriority && matchesCategory;
  });

  const filteredBugs = bugsForPriorityAndCategory.filter((bug) => {
    const matchesStatusView =
      selectedStatusView === "All" ? true : bug.status === selectedStatusView;

    return matchesStatusView;
  });

  const selectedBug = bugItems.find((bug) => bug.id === selectedBugId) ?? null;

  const resolvedBugs = bugItems.filter((bug) => bug.status === "Resolved");
  const scopedInProgressBugs = bugsForPriorityAndCategory.filter(
    (bug) => bug.status === "In Progress"
  );
  const scopedResolvedBugs = bugsForPriorityAndCategory.filter((bug) => bug.status === "Resolved");

  const priorityCounts = {
    all: bugItems.length,
    high: bugItems.filter((bug) => bug.priority === "High Priority").length,
    medium: bugItems.filter((bug) => bug.priority === "Medium Priority").length,
    low: bugItems.filter((bug) => bug.priority === "Low Priority").length,
  };

  const statusCounts = {
    inProgress: bugItems.filter((bug) => bug.status === "In Progress").length,
    resolved: resolvedBugs.length,
  };

  const filterButtons: Array<{ label: "All" | BugPriority; count: number }> = [
    { label: "All", count: priorityCounts.all },
    { label: "High Priority", count: priorityCounts.high },
    { label: "Medium Priority", count: priorityCounts.medium },
    { label: "Low Priority", count: priorityCounts.low },
  ];

  return (
    <>
      <header className="rounded-[2rem] border border-slate-200 bg-gradient-to-r from-white via-sky-50 to-cyan-50 p-6 shadow-[0_24px_70px_rgba(15,23,42,0.06)] lg:p-8">
        <div className="flex flex-col gap-5">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.35em] text-sky-600">
              Bug Review
            </p>
            <div className="mt-4 flex items-center gap-4">
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-sky-100 text-sky-700">
                <svg viewBox="0 0 24 24" className="h-7 w-7">
                  {action.icon}
                </svg>
              </span>
              <div>
                <h2 className="text-3xl font-bold text-slate-900">{action.title}</h2>
                <p className="mt-2 text-sm text-slate-600">
                  Review all reported bugs, filter by priority, and open a bug card to see the full
                  report details.
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-3">
            {filterButtons.map((filter) => {
              const isActive = selectedPriority === filter.label;

              return (
                <button
                  key={filter.label}
                  type="button"
                  onClick={() => {
                    setSelectedPriority(filter.label);
                    setSelectedStatusView("All");
                    setSelectedBugId("");
                  }}
                  className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
                    isActive
                      ? "bg-[#1c67f6] text-white shadow-lg shadow-blue-500/20"
                      : "border border-slate-200 bg-white text-slate-600 hover:border-sky-200 hover:text-sky-700"
                  }`}
                >
                  {filter.label} ({filter.count})
                </button>
              );
            })}
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => setIsCategoryMenuOpen((current) => !current)}
              className="flex items-center gap-3 rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:border-slate-300 hover:text-slate-900"
            >
              <span>Category</span>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
                {selectedCategoryLabel}
              </span>
              <svg
                viewBox="0 0 24 24"
                className={`h-4 w-4 transition ${isCategoryMenuOpen ? "rotate-180" : ""}`}
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
              >
                <path d="m6 9 6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>

            {isCategoryMenuOpen ? (
              <div className="absolute left-0 top-full z-20 mt-3 w-full max-w-sm rounded-[1.5rem] border border-slate-200 bg-white p-3 shadow-[0_18px_40px_rgba(15,23,42,0.12)]">
                <div className="max-h-72 overflow-y-auto pr-1">
                  <div className="space-y-2">
                    {[{ key: "all", label: "All Categories", count: bugItems.length }, ...bugCategoryOptions].map((category) => {
                      const isActive = selectedCategoryKey === category.key;

                      return (
                        <button
                          key={category.key}
                          type="button"
                          onClick={() => {
                            setSelectedCategoryKey(category.key);
                            setSelectedBugId("");
                            setIsCategoryMenuOpen(false);
                          }}
                          className={`flex w-full items-center justify-between rounded-2xl px-4 py-3 text-left text-sm font-semibold transition ${
                            isActive
                              ? "bg-slate-900 text-white"
                              : "bg-slate-50 text-slate-700 hover:bg-slate-100"
                          }`}
                        >
                          <span>{category.label}</span>
                          <span className="rounded-full bg-white/70 px-2 py-1 text-xs">
                            {category.count}
                          </span>
                          {isActive ? (
                            <span className="text-xs uppercase tracking-[0.2em]">Active</span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : null}
          </div>

          {topFiveCategoryOptions.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {topFiveCategoryOptions.map((category) => {
                const isActive = selectedCategoryKey === category.key;
                return (
                  <button
                    key={`top-${category.key}`}
                    type="button"
                    onClick={() => {
                      setSelectedCategoryKey(category.key);
                      setSelectedBugId("");
                    }}
                    className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                      isActive
                        ? "bg-slate-900 text-white"
                        : "border border-slate-200 bg-white text-slate-600 hover:border-sky-200 hover:text-sky-700"
                    }`}
                  >
                    {category.label} ({category.count})
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
      </header>

      <section className="mt-6 grid gap-4 md:grid-cols-3">
        <button
          type="button"
          onClick={() => {
            setSelectedPriority("All");
            setSelectedStatusView("All");
            setSelectedBugId("");
          }}
          className="rounded-3xl border border-slate-200 bg-white p-5 text-left shadow-[0_18px_40px_rgba(15,23,42,0.05)] transition hover:border-sky-200 hover:bg-sky-50"
        >
          <p className="text-sm font-medium text-slate-500">Total Bugs</p>
          <p className="mt-3 text-3xl font-bold text-slate-900">{priorityCounts.all}</p>
        </button>
        <button
          type="button"
          onClick={() => {
            setSelectedPriority("High Priority");
            setSelectedStatusView("All");
            setSelectedBugId("");
          }}
          className="rounded-3xl border border-slate-200 bg-white p-5 text-left shadow-[0_18px_40px_rgba(15,23,42,0.05)] transition hover:border-sky-200 hover:bg-sky-50"
        >
          <p className="text-sm font-medium text-slate-500">High Priority</p>
          <p className="mt-3 text-3xl font-bold text-slate-900">{priorityCounts.high}</p>
        </button>
        <button
          type="button"
          onClick={() => {
            setSelectedPriority("All");
            setSelectedStatusView("Resolved");
            setSelectedBugId("");
          }}
          className="rounded-3xl border border-slate-200 bg-white p-5 text-left shadow-[0_18px_40px_rgba(15,23,42,0.05)] transition hover:border-sky-200 hover:bg-sky-50"
        >
          <p className="text-sm font-medium text-slate-500">Resolved</p>
          <p className="mt-3 text-3xl font-bold text-slate-900">{statusCounts.resolved}</p>
        </button>
      </section>

      <section className="mt-4 flex flex-wrap gap-3">
        {(
          [
            {
              label: "All",
              count: bugsForPriorityAndCategory.length,
            },
            { label: "In Progress", count: scopedInProgressBugs.length },
            { label: "Resolved", count: scopedResolvedBugs.length },
          ] as const
        ).map((status) => {
          const isActive = selectedStatusView === status.label;

          return (
            <button
              key={status.label}
              type="button"
              onClick={() => {
                setSelectedStatusView(status.label);
                setSelectedBugId("");
              }}
              className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
                isActive
                  ? "bg-emerald-600 text-white shadow-lg shadow-emerald-500/20"
                  : "border border-slate-200 bg-white text-slate-600 hover:border-emerald-200 hover:text-emerald-700"
              }`}
            >
              {status.label} ({status.count})
            </button>
          );
        })}
      </section>

      <section className="mt-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-[0_18px_40px_rgba(15,23,42,0.05)]">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h3 className="text-xl font-semibold text-slate-900">Recent Activity</h3>
            <p className="mt-1 text-sm text-slate-500">
              {selectedStatusView === "Resolved"
                ? `Showing resolved bugs for ${selectedCategoryKey === "all" ? "all categories" : selectedCategoryLabel}.`
                : selectedStatusView === "In Progress"
                  ? `Showing in progress bugs for ${selectedCategoryKey === "all" ? "all categories" : selectedCategoryLabel}.`
                  : selectedCategoryKey === "all" && selectedPriority === "All"
                    ? "Showing all bugs."
                    : `Showing filtered bugs for ${selectedCategoryKey === "all" ? "all categories" : selectedCategoryLabel}.`}
            </p>
          </div>
          <p className="text-sm font-medium text-sky-700">{filteredBugs.length} bugs visible</p>
        </div>

        {isLoading ? (
          <div className="mt-6 rounded-3xl bg-slate-100 p-5 text-slate-600">Loading bugs...</div>
        ) : loadError ? (
          <div className="mt-6 rounded-3xl border border-rose-200 bg-rose-50 p-5 text-rose-700">
            Failed to load bugs from Supabase: {loadError}
          </div>
        ) : filteredBugs.length > 0 ? (
          <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {filteredBugs.map((bug) => {
              const priorityTone =
                bug.priority === "High Priority"
                  ? "bg-rose-100 text-rose-700"
                  : bug.priority === "Medium Priority"
                    ? "bg-amber-100 text-amber-700"
                    : "bg-emerald-100 text-emerald-700";

              return (
                <button
                  key={bug.id}
                  type="button"
                  onClick={() => setSelectedBugId(bug.id)}
                  className="rounded-[1.75rem] border border-slate-200 bg-slate-50 p-5 text-left transition hover:border-sky-200 hover:bg-white hover:shadow-[0_18px_40px_rgba(28,103,246,0.12)]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-400">
                      {bug.label}
                    </p>
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-semibold ${priorityTone}`}
                    >
                      {bug.priority}
                    </span>
                  </div>
                  <h4 className="mt-4 min-h-[5.5rem] text-lg font-semibold leading-8 text-slate-900">
                    {bug.title}
                  </h4>
                  <p className="mt-3 text-sm text-slate-500">{bug.module}</p>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="mt-6 rounded-3xl bg-slate-100 p-5 text-slate-600">
            No bugs match this filter.
          </div>
        )}
      </section>

      {selectedBug ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 px-4 py-6">
          <div className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-[2rem] border border-slate-200 bg-white p-6 shadow-[0_30px_100px_rgba(15,23,42,0.22)] lg:p-8">
            <div className="flex flex-col gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <p className="text-sm font-semibold uppercase tracking-[0.24em] text-sky-600">
                  Bug Review Popup
                </p>
                <h3 className="mt-3 text-3xl font-bold text-slate-900">{selectedBug.title}</h3>
                <p className="mt-2 text-sm text-slate-500">
                  {selectedBug.label} • {selectedBug.module} • {selectedBug.reportedAt}
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => deleteBug(selectedBug.id)}
                  disabled={isDeleting}
                  className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
                    isDeleting
                      ? "cursor-not-allowed bg-slate-200 text-slate-400"
                      : "bg-rose-100 text-rose-700 hover:bg-rose-200"
                  }`}
                >
                  {isDeleting ? "Deleting..." : "Delete"}
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedBugId("")}
                  className="rounded-full border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 transition hover:border-slate-300 hover:text-slate-900"
                >
                  Close
                </button>
              </div>
            </div>

            <div className="mt-6 grid gap-4 md:grid-cols-3">
              <div className="rounded-2xl bg-sky-50 p-4">
                <p className="text-xs font-semibold uppercase tracking-[0.24em] text-sky-700">
                  Priority
                </p>
                <p className="mt-2 text-lg font-semibold text-slate-900">{selectedBug.priority}</p>
              </div>
              <div className="rounded-2xl bg-slate-100 p-4">
                <p className="text-xs font-semibold uppercase tracking-[0.24em] text-slate-500">
                  Reporter
                </p>
                <p className="mt-2 text-lg font-semibold text-slate-900">{selectedBug.reporter}</p>
              </div>
              <div className="rounded-2xl bg-slate-100 p-4">
                <p className="text-xs font-semibold uppercase tracking-[0.24em] text-slate-500">
                  Status
                </p>
                <div className="mt-3">
                  <div className="flex flex-wrap gap-2">
                    {(["In Progress", "Resolved"] as const).map((status) => (
                      <button
                        key={status}
                        type="button"
                        onClick={() => updateBugStatus(selectedBug.id, status)}
                        disabled={isStatusSaving}
                        className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
                          selectedBug.status === status
                            ? status === "Resolved"
                              ? "bg-emerald-600 text-white"
                              : "bg-amber-500 text-white"
                            : "bg-white text-slate-600 ring-1 ring-slate-200 hover:ring-slate-300"
                        }`}
                      >
                        {status}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-6 rounded-3xl bg-slate-100 p-5">
              <p className="text-sm font-semibold uppercase tracking-[0.24em] text-slate-500">
                Bug Description
              </p>
              <p className="mt-3 text-base leading-7 text-slate-700">{selectedBug.description}</p>
            </div>

            <div className="mt-6 grid gap-6 lg:grid-cols-2">
              <div className="rounded-3xl border border-slate-200 bg-white p-5">
                <div className="flex items-center justify-between gap-3">
                  <h4 className="text-xl font-semibold text-slate-900">Screenshot Review</h4>
                  <span className="rounded-full bg-sky-100 px-3 py-1 text-xs font-semibold text-sky-700">
                    Image
                  </span>
                </div>
                <div className="mt-5 flex h-64 items-center justify-center rounded-[1.75rem] bg-gradient-to-br from-sky-100 via-white to-cyan-100">
                  {selectedBug.imageUrl ? (
                    <img
                      src={selectedBug.imageUrl}
                      alt={`Screenshot for ${selectedBug.label}`}
                      className="h-full w-full rounded-[1.75rem] object-cover"
                    />
                  ) : (
                    <div className="text-center">
                      <p className="text-base font-semibold text-slate-900">Screenshot Preview</p>
                      <p className="mt-2 text-sm text-slate-500">
                        Bug screen preview for {selectedBug.label}
                      </p>
                    </div>
                  )}
                </div>
              </div>

              <div className="rounded-3xl border border-slate-200 bg-white p-5">
                <div className="flex items-center justify-between gap-3">
                  <h4 className="text-xl font-semibold text-slate-900">Video Review</h4>
                  <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-700">
                    Video
                  </span>
                </div>
                <div className="mt-5 flex h-64 items-center justify-center rounded-[1.75rem] bg-gradient-to-br from-slate-900 via-slate-800 to-slate-700">
                  <div className="text-center text-white">
                    <p className="text-base font-semibold">Video Preview</p>
                    <p className="mt-2 text-sm text-slate-300">
                      Review clip area for {selectedBug.label}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

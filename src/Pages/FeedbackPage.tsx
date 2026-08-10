import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabaseClient";

type FeedbackRow = {
  id: string;
  user_id: string | null;
  feedback: string | null;
  created_at: string | null;
  category: string | null;
  rating: number | string | null;
};

type UserRow = {
  id: string;
  name?: string | null;
  avatar_url?: string | null;
  user_type?: string | null;
};

const getDisplayName = (user: UserRow | undefined, userId: string | null) =>
  user?.name?.trim() || (userId ? `User ${userId.slice(0, 8)}` : "Anonymous User");

const getInitial = (name: string) => name.trim().charAt(0).toUpperCase() || "U";

const formatDateTime = (value: string | null) => {
  if (!value) return "No date";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "No date";

  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const renderStars = (rating: number | string | null) => {
  const numRating = typeof rating === "string" ? parseFloat(rating) : rating ?? 0;
  const stars = [];
  for (let i = 1; i <= 5; i++) {
    const isFilled = i <= Math.round(numRating);
    stars.push(
      <svg
        key={i}
        className={`h-4 w-4 ${isFilled ? "text-amber-400 fill-amber-400" : "text-slate-300"}`}
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth="1.5"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M11.48 3.499a.562.562 0 011.04 0l2.125 5.111a.563.563 0 00.475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 00-.182.557l1.285 5.385c.116.488-.415.87-.836.619l-4.71-2.826a.563.563 0 00-.586 0l-4.71 2.826c-.42.251-.952-.131-.836-.619l1.285-5.385a.563.563 0 00-.182-.557l-4.204-3.602c-.38-.325-.178-.948.32-.988l5.518-.442a.563.563 0 00.475-.345L11.48 3.5z"
        />
      </svg>
    );
  }
  return <div className="flex items-center gap-0.5">{stars}</div>;
};

export default function FeedbackPage() {
  const [feedbacks, setFeedbacks] = useState<FeedbackRow[]>([]);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [selectedFeedbackId, setSelectedFeedbackId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [selectedRatingFilter, setSelectedRatingFilter] = useState<string>("all");
  const [sortBy, setSortBy] = useState<"newest" | "oldest" | "highest" | "lowest">("newest");
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  const loadData = async () => {
    setLoading(true);
    setMessage("");

    const [feedbackResult, userResult] = await Promise.all([
      supabase
        .from("feedbacks")
        .select("id, user_id, feedback, created_at, category, rating")
        .order("created_at", { ascending: false }),
      supabase.from("users").select("id, name, avatar_url, user_type"),
    ]);

    if (feedbackResult.error) {
      setMessage(feedbackResult.error.message || "Unable to load feedbacks from table 'feedbacks'.");
      setFeedbacks([]);
    } else {
      setFeedbacks((feedbackResult.data as FeedbackRow[]) ?? []);
    }

    if (!userResult.error) {
      setUsers((userResult.data as UserRow[]) ?? []);
    }

    setLoading(false);
  };

  useEffect(() => {
    let mounted = true;

    const init = async () => {
      await loadData();
      if (!mounted) return;
    };

    void init();

    return () => {
      mounted = false;
    };
  }, []);

  const userById = useMemo(
    () => new Map(users.map((user) => [user.id, user])),
    [users]
  );

  const categories = useMemo(() => {
    const cats = new Set<string>();
    feedbacks.forEach((f) => {
      if (f.category?.trim()) {
        cats.add(f.category.trim());
      }
    });
    return Array.from(cats);
  }, [feedbacks]);

  const stats = useMemo(() => {
    const total = feedbacks.length;
    if (total === 0) {
      return [
        { label: "Total Feedbacks", value: "0", note: "Submissions received" },
        { label: "Average Rating", value: "0.0 / 5", note: "No ratings yet" },
        { label: "5-Star Reviews", value: "0", note: "Highest satisfaction" },
        { label: "Categories", value: "0", note: "Feedback types" },
      ];
    }

    let sumRating = 0;
    let fiveStarCount = 0;

    feedbacks.forEach((f) => {
      const r = typeof f.rating === "string" ? parseFloat(f.rating) : f.rating ?? 0;
      sumRating += r;
      if (Math.round(r) === 5) fiveStarCount++;
    });

    const avg = (sumRating / total).toFixed(1);

    return [
      {
        label: "Total Feedbacks",
        value: total.toString(),
        note: "All user submissions",
      },
      {
        label: "Average Rating",
        value: `${avg} / 5`,
        note: "Overall satisfaction",
      },
      {
        label: "5-Star Reviews",
        value: `${fiveStarCount} (${Math.round((fiveStarCount / total) * 100)}%)`,
        note: "Top rated reviews",
      },
      {
        label: "Categories",
        value: categories.length.toString(),
        note: "Active feedback topics",
      },
    ];
  }, [feedbacks, categories]);

  const filteredFeedbacks = useMemo(() => {
    const normalizedSearch = searchTerm.trim().toLowerCase();

    const list = feedbacks.filter((item) => {
      const user = userById.get(item.user_id ?? "");
      const userName = getDisplayName(user, item.user_id);
      const matchesCategory =
        selectedCategory === "all" ||
        item.category?.trim().toLowerCase() === selectedCategory.toLowerCase();

      const numRating =
        typeof item.rating === "string" ? parseFloat(item.rating) : item.rating ?? 0;
      const matchesRating =
        selectedRatingFilter === "all" ||
        Math.round(numRating) === parseInt(selectedRatingFilter, 10);

      if (!matchesCategory || !matchesRating) return false;
      if (!normalizedSearch) return true;

      const haystack = [
        item.feedback,
        item.category,
        userName,
        item.user_id,
      ]
        .join(" ")
        .toLowerCase();

      return haystack.includes(normalizedSearch);
    });

    return list.sort((a, b) => {
      const timeA = new Date(a.created_at ?? 0).getTime();
      const timeB = new Date(b.created_at ?? 0).getTime();
      const ratingA = typeof a.rating === "string" ? parseFloat(a.rating) : a.rating ?? 0;
      const ratingB = typeof b.rating === "string" ? parseFloat(b.rating) : b.rating ?? 0;

      if (sortBy === "newest") return timeB - timeA;
      if (sortBy === "oldest") return timeA - timeB;
      if (sortBy === "highest") return ratingB - ratingA;
      if (sortBy === "lowest") return ratingA - ratingB;
      return 0;
    });
  }, [feedbacks, userById, selectedCategory, selectedRatingFilter, searchTerm, sortBy]);

  const selectedFeedback =
    filteredFeedbacks.find((f) => f.id === selectedFeedbackId) ??
    filteredFeedbacks[0] ??
    null;

  const handleDelete = async (id: string) => {
    if (!window.confirm("Are you sure you want to delete this feedback entry?")) {
      return;
    }

    setDeletingId(id);
    setMessage("");

    const { error } = await supabase.from("feedbacks").delete().eq("id", id);

    if (error) {
      setMessage(error.message || "Failed to delete feedback record.");
    } else {
      setMessage("Feedback deleted successfully.");
      setFeedbacks((prev) => prev.filter((item) => item.id !== id));
      if (selectedFeedbackId === id) {
        setSelectedFeedbackId(null);
      }
    }
    setDeletingId(null);
  };

  return (
    <>
      <header className="rounded-[2rem] border border-slate-200 bg-gradient-to-r from-white via-sky-50 to-cyan-50 p-6 shadow-[0_24px_70px_rgba(15,23,42,0.06)] lg:p-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.35em] text-sky-600">
              User Management
            </p>
            <h2 className="mt-3 text-3xl font-bold text-slate-900 sm:text-4xl">
              User Feedback & Reviews
            </h2>
            <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-600 sm:text-base">
              Monitor student ratings, learning content feedback, and app experience reviews from the Supabase database.
            </p>
          </div>
          <button
            type="button"
            onClick={loadData}
            className="self-start sm:self-center inline-flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50"
          >
            <svg
              className={`h-4 w-4 ${loading ? "animate-spin text-sky-600" : "text-slate-500"}`}
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
              />
            </svg>
            Refresh Data
          </button>
        </div>
      </header>

      <section className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {stats.map((item, index) => (
          <article
            key={item.label}
            className={`rounded-3xl border p-5 shadow-[0_18px_40px_rgba(15,23,42,0.05)] ${
              index === 0
                ? "border-sky-100 bg-sky-50"
                : index === 1
                  ? "border-amber-100 bg-amber-50"
                  : index === 2
                    ? "border-emerald-100 bg-emerald-50"
                    : "border-violet-100 bg-violet-50"
            }`}
          >
            <p className="text-sm font-semibold uppercase tracking-[0.22em] text-slate-500">
              {item.label}
            </p>
            <p className="mt-3 text-4xl font-bold text-slate-900">
              {item.value}
            </p>
            <p className="mt-1 text-sm text-slate-500">{item.note}</p>
          </article>
        ))}
      </section>

      <section className="mt-6 grid gap-6 xl:grid-cols-[0.95fr_1.35fr]">
        {/* Left column: Filters & Feedback List */}
        <article className="rounded-3xl border border-slate-200 bg-white p-5 shadow-[0_18px_40px_rgba(15,23,42,0.05)]">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <label className="block flex-1">
              <span className="text-sm font-semibold text-slate-700">Search Feedback</span>
              <input
                type="text"
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                placeholder="User name, feedback text, category..."
                className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-800 outline-none transition focus:border-sky-400 focus:ring-4 focus:ring-sky-100"
              />
            </label>
            <div className="rounded-2xl bg-sky-50 px-4 py-3 text-sm font-semibold text-sky-700">
              {filteredFeedbacks.length} records
            </div>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <label className="block">
              <span className="text-sm font-semibold text-slate-700">Category</span>
              <select
                value={selectedCategory}
                onChange={(event) => setSelectedCategory(event.target.value)}
                className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-sky-400 focus:ring-4 focus:ring-sky-100"
              >
                <option value="all">All Categories</option>
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-sm font-semibold text-slate-700">Rating</span>
              <select
                value={selectedRatingFilter}
                onChange={(event) => setSelectedRatingFilter(event.target.value)}
                className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-sky-400 focus:ring-4 focus:ring-sky-100"
              >
                <option value="all">All Ratings</option>
                <option value="5">5 Stars</option>
                <option value="4">4 Stars</option>
                <option value="3">3 Stars</option>
                <option value="2">2 Stars</option>
                <option value="1">1 Star</option>
              </select>
            </label>

            <label className="block">
              <span className="text-sm font-semibold text-slate-700">Sort By</span>
              <select
                value={sortBy}
                onChange={(event) => setSortBy(event.target.value as any)}
                className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-sky-400 focus:ring-4 focus:ring-sky-100"
              >
                <option value="newest">Newest First</option>
                <option value="oldest">Oldest First</option>
                <option value="highest">Highest Rating</option>
                <option value="lowest">Lowest Rating</option>
              </select>
            </label>
          </div>

          <div className="mt-5 max-h-[620px] space-y-3 overflow-y-auto pr-1">
            {loading ? (
              <p className="text-sm text-slate-500">Loading feedbacks...</p>
            ) : filteredFeedbacks.length === 0 ? (
              <div className="rounded-2xl bg-slate-50 p-6 text-center text-slate-500">
                <p className="font-semibold text-slate-700">No feedback records found</p>
                <p className="mt-1 text-sm">Try clearing search or changing filters.</p>
              </div>
            ) : (
              filteredFeedbacks.map((item) => {
                const userName = getDisplayName(userById.get(item.user_id ?? ""), item.user_id);
                const isActive = selectedFeedback?.id === item.id;

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedFeedbackId(item.id)}
                    className={`w-full rounded-2xl border p-4 text-left transition ${
                      isActive
                        ? "border-sky-300 bg-sky-50 ring-2 ring-sky-100"
                        : "border-slate-200 bg-white hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#1c67f6] text-sm font-bold text-white">
                        {getInitial(userName)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="font-semibold text-slate-900">{userName}</p>
                          <span className="text-xs text-slate-400">
                            {formatDateTime(item.created_at)}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center justify-between gap-2">
                          {renderStars(item.rating)}
                          {item.category ? (
                            <span className="rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-medium text-sky-700">
                              {item.category}
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-2 line-clamp-2 text-sm leading-6 text-slate-600">
                          {item.feedback || "No feedback text"}
                        </p>
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </article>

        {/* Right column: Selected Feedback Detail Pane */}
        <article className="rounded-3xl border border-slate-200 bg-white p-5 shadow-[0_18px_40px_rgba(15,23,42,0.05)]">
          {selectedFeedback ? (
            <>
              <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                <span className="rounded-full bg-sky-100 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-sky-700">
                  Feedback Detail
                </span>
                <button
                  type="button"
                  onClick={() => handleDelete(selectedFeedback.id)}
                  disabled={deletingId === selectedFeedback.id}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-600 transition hover:bg-rose-100 disabled:opacity-50"
                >
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                  </svg>
                  {deletingId === selectedFeedback.id ? "Deleting..." : "Delete Entry"}
                </button>
              </div>

              <div className="mt-5 grid gap-4 lg:grid-cols-2">
                <div className="rounded-2xl bg-slate-50 p-5">
                  <p className="text-xs font-semibold uppercase tracking-[0.25em] text-slate-400">
                    User Info
                  </p>
                  <p className="mt-3 text-lg font-semibold leading-7 text-slate-900">
                    {getDisplayName(
                      userById.get(selectedFeedback.user_id ?? ""),
                      selectedFeedback.user_id
                    )}
                  </p>
                  <p className="mt-1 break-all text-xs font-mono text-slate-500">
                    ID: {selectedFeedback.user_id || "Anonymous"}
                  </p>
                </div>

                <div className="rounded-2xl bg-slate-50 p-5">
                  <p className="text-xs font-semibold uppercase tracking-[0.25em] text-slate-400">
                    Rating & Category
                  </p>
                  <div className="mt-3 flex items-center gap-3">
                    {renderStars(selectedFeedback.rating)}
                    <span className="text-sm font-bold text-slate-800">
                      {selectedFeedback.rating ?? "No rating"} / 5
                    </span>
                  </div>
                  <div className="mt-3">
                    <span className="inline-block rounded-full bg-sky-100 px-3 py-1 text-xs font-semibold text-sky-700">
                      {selectedFeedback.category || "General Feedback"}
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-5 rounded-2xl bg-sky-50/60 border border-sky-100 p-5">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-[0.25em] text-sky-700">
                    Feedback Message
                  </p>
                  <p className="text-xs text-slate-500">
                    Submitted on {formatDateTime(selectedFeedback.created_at)}
                  </p>
                </div>
                <p className="mt-4 whitespace-pre-wrap break-words text-base leading-7 text-slate-800 font-medium">
                  {selectedFeedback.feedback || "No text content provided."}
                </p>
              </div>

              <div className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-xs font-semibold uppercase tracking-[0.25em] text-slate-400">
                  Metadata & System Details
                </p>
                <div className="mt-3 grid gap-2 text-xs text-slate-600 sm:grid-cols-2">
                  <div>
                    <span className="font-semibold text-slate-700">Feedback Record ID:</span>
                    <p className="mt-0.5 break-all font-mono text-slate-500">{selectedFeedback.id}</p>
                  </div>
                  <div>
                    <span className="font-semibold text-slate-700">Database Table:</span>
                    <p className="mt-0.5 font-mono text-slate-500">public.feedbacks</p>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="flex min-h-[420px] items-center justify-center rounded-2xl bg-slate-50 text-center">
              <div>
                <p className="text-lg font-semibold text-slate-700">No Feedback Selected</p>
                <p className="mt-2 text-sm text-slate-500">
                  Select a feedback entry from the list to view detailed submission information.
                </p>
              </div>
            </div>
          )}

          {message ? (
            <p className="mt-4 rounded-2xl bg-slate-100 px-4 py-3 text-sm text-slate-600">
              {message}
            </p>
          ) : null}
        </article>
      </section>
    </>
  );
}

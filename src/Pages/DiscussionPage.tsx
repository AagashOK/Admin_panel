import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabaseClient";

type DiscussionRow = {
  id: string;
  parent_id: string | null;
  user_id: string | null;
  question_id: string | null;
  content: string | null;
  created_at: string | null;
};

type UserRow = {
  id: string;
  name?: string | null;
  avatar_url?: string | null;
  user_type?: string | null;
};

type QuestionRow = {
  id: string;
  subject_id?: string | null;
  chapter_id?: string | null;
  question?: string | null;
  question_name?: string | null;
  question_text?: string | null;
  question_title?: string | null;
  content?: string | null;
  text?: string | null;
  doubt?: string | null;
  title?: string | null;
  name?: string | null;
};

type SubjectRow = {
  id: string;
  standard?: string | null;
  subject_name: string | null;
};

type ChapterRow = {
  id: string;
  subject_id: string | null;
  name: string | null;
};

type Thread = {
  root: DiscussionRow;
  replies: DiscussionRow[];
};

type StatusFilter = "all" | "pending" | "resolved";

const maxReplyLength = 300;
const adminDisplayName = "Admin";

const getQuestionText = (question: QuestionRow | undefined) =>
  (
    question?.question ??
    question?.question_name ??
    question?.question_text ??
    question?.question_title ??
    question?.content ??
    question?.text ??
    question?.doubt ??
    question?.title ??
    question?.name ??
    ""
  ).trim() || "Question not found";

const configuredAdminUserId = import.meta.env.VITE_ADMIN_USER_ID?.trim() || "";

const getDisplayName = (user: UserRow | undefined, userId: string | null) =>
  user?.name?.trim() || (userId ? `User ${userId.slice(0, 8)}` : "Unknown user");

const isAdminDiscussionUser = (user: UserRow | undefined, userId: string | null) =>
  user?.user_type?.trim().toLowerCase() === "admin" ||
  Boolean(configuredAdminUserId && userId === configuredAdminUserId);

// A reply is treated as an Admin reply when:
// 1. user_id is null (old admin replies)
// 2. OR user_id matches the root post's user_id (admin stored original poster's uuid)
const getDiscussionAuthorName = (
  user: UserRow | undefined,
  userId: string | null,
  isReply = false,
  rootUserId: string | null = null,
) =>
  (isReply && !userId)
    ? adminDisplayName
    : (isReply && userId && userId === rootUserId)
      ? adminDisplayName
      : isAdminDiscussionUser(user, userId)
        ? adminDisplayName
        : getDisplayName(user, userId);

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

export default function DiscussionPage() {
  const [discussions, setDiscussions] = useState<DiscussionRow[]>([]);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [questions, setQuestions] = useState<QuestionRow[]>([]);
  const [subjects, setSubjects] = useState<SubjectRow[]>([]);
  const [chapters, setChapters] = useState<ChapterRow[]>([]);
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedSubjectId, setSelectedSubjectId] = useState("all");
  const [selectedChapterId, setSelectedChapterId] = useState("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");

  const fetchDiscussions = async () => {
    const { data, error } = await supabase
      .from("discussion")
      .select("id, parent_id, user_id, question_id, content, created_at")
      .order("created_at", { ascending: false });

    if (error) {
      setMessage(error.message || "Unable to load discussions.");
      setDiscussions([]);
      return;
    }

    setDiscussions((data as DiscussionRow[]) ?? []);
  };

  useEffect(() => {
    let mounted = true;

    const loadData = async () => {
      setLoading(true);
      setMessage("");

      const [
        discussionResult,
        userResult,
        questionResult,
        subjectResult,
        chapterResult,
      ] = await Promise.all([
        supabase
          .from("discussion")
          .select("id, parent_id, user_id, question_id, content, created_at")
          .order("created_at", { ascending: false }),
        supabase.from("users").select("id, name, avatar_url, user_type"),
        supabase.from("questions").select("*"),
        supabase
          .from("subjects")
          .select("id, standard, subject_name")
          .order("subject_name", { ascending: true }),
        supabase
          .from("chapters")
          .select("id, subject_id, name")
          .order("name", { ascending: true }),
      ]);

      if (!mounted) return;

      if (discussionResult.error) {
        setMessage(discussionResult.error.message || "Unable to load discussions.");
        setDiscussions([]);
      } else {
        setDiscussions((discussionResult.data as DiscussionRow[]) ?? []);
      }

      if (!userResult.error) {
        setUsers((userResult.data as UserRow[]) ?? []);
      }

      if (!questionResult.error) {
        setQuestions((questionResult.data as QuestionRow[]) ?? []);
      } else {
        setMessage(questionResult.error.message || "Unable to load linked questions.");
      }

      if (!subjectResult.error) {
        setSubjects((subjectResult.data as SubjectRow[]) ?? []);
      }

      if (!chapterResult.error) {
        setChapters((chapterResult.data as ChapterRow[]) ?? []);
      }

      setLoading(false);
    };

    void loadData();

    return () => {
      mounted = false;
    };
  }, []);

  const userById = useMemo(
    () => new Map(users.map((user) => [user.id, user])),
    [users],
  );

  const questionById = useMemo(
    () => new Map(questions.map((question) => [question.id, question])),
    [questions],
  );

  const subjectById = useMemo(
    () => new Map(subjects.map((subject) => [subject.id, subject])),
    [subjects],
  );

  const chapterById = useMemo(
    () => new Map(chapters.map((chapter) => [chapter.id, chapter])),
    [chapters],
  );

  const threads = useMemo<Thread[]>(() => {
    const repliesByParent = new Map<string, DiscussionRow[]>();
    discussions
      .filter((discussion) => discussion.parent_id)
      .forEach((reply) => {
        const parentId = reply.parent_id ?? "";
        repliesByParent.set(parentId, [...(repliesByParent.get(parentId) ?? []), reply]);
      });

    return discussions
      .filter((discussion) => !discussion.parent_id)
      .map((root) => ({
        root,
        replies: (repliesByParent.get(root.id) ?? []).sort(
          (first, second) =>
            new Date(first.created_at ?? 0).getTime() -
            new Date(second.created_at ?? 0).getTime(),
        ),
      }));
  }, [discussions]);

  const visibleSubjectOptions = useMemo(() => {
    const subjectIds = new Set(
      threads
        .map(({ root }) => questionById.get(root.question_id ?? "")?.subject_id)
        .filter(Boolean),
    );

    return subjects.filter((subject) => subjectIds.has(subject.id));
  }, [questionById, subjects, threads]);

  const visibleChapterOptions = useMemo(() => {
    const chapterIds = new Set(
      threads
        .map(({ root }) => questionById.get(root.question_id ?? ""))
        .filter(
          (question) =>
            question &&
            (selectedSubjectId === "all" || question.subject_id === selectedSubjectId),
        )
        .map((question) => question?.chapter_id)
        .filter(Boolean),
    );

    return chapters.filter((chapter) => chapterIds.has(chapter.id));
  }, [chapters, questionById, selectedSubjectId, threads]);

  const stats = useMemo(() => {
    const totalReplies = threads.reduce(
      (total, thread) => total + thread.replies.length,
      0,
    );
    const pending = threads.filter((thread) => thread.replies.length === 0).length;
    const resolved = threads.filter((thread) => thread.replies.length > 0).length;

    return [
      {
        label: "Questions Asked",
        value: pending,
        note: "Unresolved discussion threads",
      },
      {
        label: "Replies",
        value: totalReplies,
        note: "Answers posted",
      },
      {
        label: "Resolved",
        value: resolved,
        note: "Admin replied",
      },
      {
        label: "Pending",
        value: pending,
        note: "Need admin reply",
      },
    ];
  }, [threads]);

  const filteredThreads = useMemo(() => {
    const normalizedSearch = searchTerm.trim().toLowerCase();

    return threads.filter(({ root, replies }) => {
      const user = userById.get(root.user_id ?? "");
      const question = questionById.get(root.question_id ?? "");
      const isResolved = replies.length > 0;
      const matchesStatus =
        statusFilter === "all" ||
        (statusFilter === "resolved" && isResolved) ||
        (statusFilter === "pending" && !isResolved);
      const matchesSubject =
        selectedSubjectId === "all" || question?.subject_id === selectedSubjectId;
      const matchesChapter =
        selectedChapterId === "all" || question?.chapter_id === selectedChapterId;

      if (!matchesStatus || !matchesSubject || !matchesChapter) return false;
      if (!normalizedSearch) return true;

      const haystack = [
        root.content,
        getQuestionText(question),
        subjectById.get(question?.subject_id ?? "")?.subject_name,
        chapterById.get(question?.chapter_id ?? "")?.name,
        getDisplayName(user, root.user_id),
        ...replies.map((reply) => reply.content),
      ]
        .join(" ")
        .toLowerCase();

      return haystack.includes(normalizedSearch);
    });
  }, [
    chapterById,
    questionById,
    searchTerm,
    selectedChapterId,
    selectedSubjectId,
    statusFilter,
    subjectById,
    threads,
    userById,
  ]);

  const selectedThread =
    filteredThreads.find((thread) => thread.root.id === selectedThreadId) ??
    filteredThreads[0] ??
    null;

  const handleReplySubmit = async () => {
    if (!selectedThread) return;

    const normalizedReply = replyText.trim();
    if (!normalizedReply) {
      setMessage("Please type a reply before posting.");
      return;
    }

    setSubmitting(true);
    setMessage("");

    const adminUserId = configuredAdminUserId;

    if (!adminUserId) {
      setMessage("Admin user id is missing. Set VITE_ADMIN_USER_ID before replying.");
      setSubmitting(false);
      return;
    }

    // When admin replies:
    // - parent_id  → links this reply to the original question thread
    // - user_id    → stores the original poster's UUID (who the admin replied to)
    //               FK passes because that UUID exists in auth.users
    //               Display shows "Admin" via getDiscussionAuthorName (isReply && userId === rootUserId)
    const replyPayload: Omit<DiscussionRow, "id" | "created_at"> = {
      parent_id: selectedThread.root.id,             // link reply to root thread
      question_id: selectedThread.root.question_id,  // keep question context
      user_id: selectedThread.root.user_id,          // store original poster's user_id
      content: normalizedReply,
    };

    const { error } = await supabase.from("discussion").insert(replyPayload);

    if (error) {
      setMessage(error.message || "Unable to post reply.");
    } else {
      setReplyText("");
      setMessage("Reply posted successfully.");
      await fetchDiscussions();
      setStatusFilter("resolved");
    }

    setSubmitting(false);
  };

  return (
    <>
      <header className="rounded-[2rem] border border-slate-200 bg-gradient-to-r from-white via-sky-50 to-cyan-50 p-6 shadow-[0_24px_70px_rgba(15,23,42,0.06)] lg:p-8">
        <p className="text-sm font-semibold uppercase tracking-[0.35em] text-sky-600">
          User Discussions
        </p>
        <h2 className="mt-3 text-3xl font-bold text-slate-900 sm:text-4xl">
          Question replies
        </h2>
        <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-600 sm:text-base">
          View student discussion comments from questions and answer them from the admin panel.
        </p>
      </header>

      <section className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {stats.map((item, index) => (
          <article
            key={item.label}
            className={`rounded-3xl border p-5 shadow-[0_18px_40px_rgba(15,23,42,0.05)] ${
              index === 0
                ? "border-sky-100 bg-sky-50"
                : index === 1
                  ? "border-emerald-100 bg-emerald-50"
                  : index === 2
                    ? "border-violet-100 bg-violet-50"
                    : "border-amber-100 bg-amber-50"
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
        <article className="rounded-3xl border border-slate-200 bg-white p-5 shadow-[0_18px_40px_rgba(15,23,42,0.05)]">
          <div className="mb-5 grid gap-2 sm:grid-cols-3">
            {[
              { id: "all", label: "All" },
              { id: "pending", label: "Pending" },
              { id: "resolved", label: "Resolved" },
            ].map((item) => {
              const isActive = statusFilter === item.id;

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setStatusFilter(item.id as StatusFilter)}
                  className={`rounded-2xl px-4 py-3 text-sm font-semibold transition ${
                    isActive
                      ? "bg-[#1c67f6] text-white shadow-lg shadow-blue-500/20"
                      : "bg-slate-50 text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <label className="block flex-1">
              <span className="text-sm font-semibold text-slate-700">Search discussions</span>
              <input
                type="text"
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                placeholder="Question, user, or comment"
                className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-800 outline-none transition focus:border-sky-400 focus:ring-4 focus:ring-sky-100"
              />
            </label>
            <div className="rounded-2xl bg-sky-50 px-4 py-3 text-sm font-semibold text-sky-700">
              {filteredThreads.length} threads
            </div>
          </div>

          <div className="mt-4 grid gap-3 md:grid-cols-2">
            <label className="block">
              <span className="text-sm font-semibold text-slate-700">Subject</span>
              <select
                value={selectedSubjectId}
                onChange={(event) => {
                  setSelectedSubjectId(event.target.value);
                  setSelectedChapterId("all");
                }}
                className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-800 outline-none transition focus:border-sky-400 focus:ring-4 focus:ring-sky-100"
              >
                <option value="all">All subjects</option>
                {visibleSubjectOptions.map((subject) => (
                  <option key={subject.id} value={subject.id}>
                    {subject.subject_name || "Untitled subject"}
                    {subject.standard ? ` - ${subject.standard}` : ""}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-sm font-semibold text-slate-700">Chapter</span>
              <select
                value={selectedChapterId}
                onChange={(event) => setSelectedChapterId(event.target.value)}
                className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-800 outline-none transition focus:border-sky-400 focus:ring-4 focus:ring-sky-100"
              >
                <option value="all">All chapters</option>
                {visibleChapterOptions.map((chapter) => (
                  <option key={chapter.id} value={chapter.id}>
                    {chapter.name || "Untitled chapter"}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="mt-5 max-h-[640px] space-y-3 overflow-y-auto pr-1">
            {loading ? (
              <p className="text-sm text-slate-500">Loading discussions...</p>
            ) : filteredThreads.length === 0 ? (
              <p className="rounded-2xl bg-slate-50 p-4 text-sm text-slate-500">
                No discussion records found.
              </p>
            ) : (
              filteredThreads.map(({ root, replies }) => {
                const userName = getDisplayName(userById.get(root.user_id ?? ""), root.user_id);
                const question = questionById.get(root.question_id ?? "");
                const subjectName =
                  subjectById.get(question?.subject_id ?? "")?.subject_name || "No subject linked";
                const chapterName =
                  chapterById.get(question?.chapter_id ?? "")?.name || "No chapter linked";
                const isActive = selectedThread?.root.id === root.id;

                return (
                  <button
                    key={root.id}
                    type="button"
                    onClick={() => setSelectedThreadId(root.id)}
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
                            {formatDateTime(root.created_at)}
                          </span>
                        </div>
                        <p className="mt-2 line-clamp-2 text-sm leading-6 text-slate-600">
                          {root.content || "No content"}
                        </p>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-slate-500">
                            {subjectName}
                          </span>
                          <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-slate-500">
                            {chapterName}
                          </span>
                          <span className="rounded-full bg-sky-100 px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em] text-sky-700">
                            {replies.length} replies
                          </span>
                          <span
                            className={`rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em] ${
                              replies.length > 0
                                ? "bg-emerald-100 text-emerald-700"
                                : "bg-amber-100 text-amber-700"
                            }`}
                          >
                            {replies.length > 0 ? "Resolved" : "Pending"}
                          </span>
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </article>

        <article className="rounded-3xl border border-slate-200 bg-white p-5 shadow-[0_18px_40px_rgba(15,23,42,0.05)]">
          {selectedThread ? (
            <>
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="rounded-2xl bg-slate-50 p-5">
                  <p className="text-xs font-semibold uppercase tracking-[0.25em] text-slate-400">
                    User
                  </p>
                  <p className="mt-3 text-lg font-semibold leading-7 text-slate-900">
                    {getDisplayName(
                      userById.get(selectedThread.root.user_id ?? ""),
                      selectedThread.root.user_id,
                    )}
                  </p>
                  <p className="mt-1 text-sm text-slate-500">
                    Asked on {formatDateTime(selectedThread.root.created_at)}
                  </p>
                </div>

                <div className="rounded-2xl bg-slate-50 p-5">
                  <p className="text-xs font-semibold uppercase tracking-[0.25em] text-slate-400">
                    Subject / Chapter
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-slate-500">
                      {subjectById.get(
                        questionById.get(selectedThread.root.question_id ?? "")?.subject_id ?? "",
                      )?.subject_name || "No subject linked"}
                    </span>
                    <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-slate-500">
                      {chapterById.get(
                        questionById.get(selectedThread.root.question_id ?? "")?.chapter_id ?? "",
                      )?.name || "No chapter linked"}
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-4 rounded-2xl bg-amber-50 p-5">
                <p className="text-xs font-semibold uppercase tracking-[0.25em] text-amber-700">
                  User Doubt
                </p>
                <p className="mt-3 whitespace-pre-wrap break-words text-lg font-semibold leading-7 text-slate-900">
                  {selectedThread.root.content || "No doubt text"}
                </p>
              </div>

              <div className="mt-4 rounded-2xl bg-sky-50 p-5">
                <p className="text-xs font-semibold uppercase tracking-[0.25em] text-sky-700">
                  Linked Question
                </p>
                <p className="mt-3 text-lg font-semibold leading-7 text-slate-900">
                  {getQuestionText(questionById.get(selectedThread.root.question_id ?? ""))}
                </p>
                <p className="mt-3 break-all text-xs text-slate-500">
                  Question ID: {selectedThread.root.question_id || "Not linked"}
                </p>
              </div>

              <div className="mt-5 space-y-4">
                {[selectedThread.root, ...selectedThread.replies].map((item) => {
                  const isReply = item.parent_id !== null;
                  // Pass rootUserId so admin replies (which store the original
                  // poster's user_id to satisfy FK) are still shown as "Admin"
                  const userName = getDiscussionAuthorName(
                    userById.get(item.user_id ?? ""),
                    item.user_id,
                    isReply,
                    selectedThread.root.user_id, // rootUserId: detect admin replies
                  );

                  return (
                    <div
                      key={item.id}
                      className={`flex gap-3 rounded-2xl border p-4 ${
                        isReply ? "ml-6 border-sky-100 bg-sky-50" : "border-slate-200 bg-white"
                      }`}
                    >
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-slate-900 text-sm font-bold text-white">
                        {getInitial(userName)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="font-semibold text-slate-900">{userName}</p>
                          <span className="text-xs text-slate-400">
                            {formatDateTime(item.created_at)}
                          </span>
                        </div>
                        <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">
                          {item.content || "No content"}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <label className="block">
                  <span className="text-sm font-semibold text-slate-700">Admin reply</span>
                  <textarea
                    value={replyText}
                    onChange={(event) =>
                      setReplyText(event.target.value.slice(0, maxReplyLength))
                    }
                    placeholder="Type your answer to this user..."
                    rows={4}
                    className="mt-2 w-full resize-none rounded-2xl border border-slate-200 bg-white px-4 py-3 text-slate-800 outline-none transition focus:border-sky-400 focus:ring-4 focus:ring-sky-100"
                  />
                </label>
                <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-sm text-slate-500">
                    {replyText.length}/{maxReplyLength}
                  </p>
                  <button
                    type="button"
                    onClick={handleReplySubmit}
                    disabled={submitting}
                    className="rounded-full bg-[#1c67f6] px-6 py-3 text-sm font-semibold uppercase tracking-[0.2em] text-white transition hover:bg-sky-700 disabled:cursor-not-allowed disabled:bg-slate-300"
                  >
                    {submitting ? "Posting..." : "Reply"}
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="flex min-h-[420px] items-center justify-center rounded-2xl bg-slate-50 text-center">
              <div>
                <p className="text-lg font-semibold text-slate-700">No discussions yet</p>
                <p className="mt-2 text-sm text-slate-500">
                  New user questions will appear here.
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

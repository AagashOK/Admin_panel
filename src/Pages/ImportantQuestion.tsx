import { useCallback, useEffect, useMemo, useState } from "react";
import { setAdminHeaders, supabase } from "../lib/supabaseClient";

const IMPORTANT_QUESTION_TABLE = "important_Queation";
const QUESTION_MARK_CATEGORIES = ["2m", "3m", "4m", "5m", "7m", "10m"] as const;
type QuestionMarkCategory = (typeof QUESTION_MARK_CATEGORIES)[number];

type SubjectRow = {
  id: string;
  standard: string | null;
  subject_name: string;
};

type ChapterRow = {
  id: string;
  subject_id: string;
  name: string;
};

type ImportantQuestionRow = {
  // Supabase tables may use either bigint or UUID primary keys.
  id: number | string;
  created_at: string | null;
  subject_id: string;
  chapter_id: string;
  question: string;
  category: QuestionMarkCategory | null;
  storage_path: string | null;
};

type ImportantQuestionView = ImportantQuestionRow & {
  subjectName: string;
  standard: string | null;
  chapterName: string;
};

type FormState = {
  subjectId: string;
  chapterId: string;
  question: string;
  category: QuestionMarkCategory | "";
  storagePath: string;
};

const initialFormState = (): FormState => ({
  subjectId: "",
  chapterId: "",
  question: "",
  category: "",
  storagePath: "",
});

const restoreAdminHeaders = () => {
  try {
    const savedUser = localStorage.getItem("admin_user");
    if (!savedUser) return;
    const parsed = JSON.parse(savedUser) as { name?: string; role?: string };
    if (parsed.name && parsed.role) {
      setAdminHeaders(parsed.name, parsed.role);
    }
  } catch {
    // Ignore localStorage parse failures
  }
};

const formatDateTime = (value: string | null) => {
  if (!value) return "Just now";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "Just now";

  return parsed.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

export default function ImportantQuestion() {
  const [subjects, setSubjects] = useState<SubjectRow[]>([]);
  const [chapters, setChapters] = useState<ChapterRow[]>([]);
  const [records, setRecords] = useState<ImportantQuestionRow[]>([]);
  const [standardFilter, setStandardFilter] = useState<string>("all");

  const [form, setForm] = useState<FormState>(initialFormState);
  const [editingId, setEditingId] = useState<number | string | null>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<number | string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const [searchTerm, setSearchTerm] = useState("");
  const [listSubjectFilter, setListSubjectFilter] = useState("all");

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);

    const [subjectsRes, chaptersRes, importantRes] = await Promise.all([
      supabase
        .from("subjects")
        .select("id, standard, subject_name")
        .order("standard", { ascending: true })
        .order("subject_name", { ascending: true }),
      supabase
        .from("chapters")
        .select("id, subject_id, name")
        .order("name", { ascending: true }),
      supabase
        .from(IMPORTANT_QUESTION_TABLE)
        .select("*")
        .order("created_at", { ascending: false }),
    ]);

    if (subjectsRes.error) {
      setErrorMessage(subjectsRes.error.message || "Failed to load subjects.");
    } else {
      setSubjects((subjectsRes.data as SubjectRow[]) ?? []);
    }

    if (chaptersRes.error) {
      setErrorMessage((prev) => prev ?? (chaptersRes.error?.message || "Failed to load chapters."));
    } else {
      setChapters((chaptersRes.data as ChapterRow[]) ?? []);
    }

    if (importantRes.error) {
      setErrorMessage(
        (prev) =>
          prev ??
          (importantRes.error?.message ||
            `Failed to load records from '${IMPORTANT_QUESTION_TABLE}'.`)
      );
      setRecords([]);
    } else {
      const normalized = ((importantRes.data ?? []) as Array<Record<string, unknown>>)
        .map((row): ImportantQuestionRow | null => {
          const id =
            typeof row.id === "number"
              ? row.id
              : typeof row.id === "string" && row.id.trim()
              ? row.id
              : null;
          const subjectId = typeof row.subject_id === "string" ? row.subject_id : "";
          const chapterId = typeof row.chapter_id === "string" ? row.chapter_id : "";
          const question = typeof row.question === "string" ? row.question : "";
          const category = QUESTION_MARK_CATEGORIES.includes(
            row.category as QuestionMarkCategory
          )
            ? (row.category as QuestionMarkCategory)
            : null;

          if (id === null || (typeof id === "number" && !Number.isFinite(id))) {
            return null;
          }

          return {
            id,
            created_at: typeof row.created_at === "string" ? row.created_at : null,
            subject_id: subjectId,
            chapter_id: chapterId,
            question,
            category,
            storage_path:
              typeof row.storage_path === "string" ? row.storage_path : null,
          };
        })
        .filter((row): row is ImportantQuestionRow => row !== null);

      setRecords(normalized);
    }

    setLoading(false);
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const subjectById = useMemo(
    () => new Map(subjects.map((subject) => [subject.id, subject])),
    [subjects]
  );

  const chapterById = useMemo(
    () => new Map(chapters.map((chapter) => [chapter.id, chapter])),
    [chapters]
  );

  const standardOptions = useMemo(() => {
    const standards = Array.from(
      new Set(
        subjects
          .map((subject) => subject.standard?.trim())
          .filter((value): value is string => Boolean(value))
      )
    );
    return standards.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }, [subjects]);

  const visibleSubjects = useMemo(() => {
    if (standardFilter === "all") return subjects;
    return subjects.filter((subject) => subject.standard === standardFilter);
  }, [standardFilter, subjects]);

  const visibleChapters = useMemo(() => {
    if (!form.subjectId) return [];
    return chapters.filter((chapter) => chapter.subject_id === form.subjectId);
  }, [chapters, form.subjectId]);

  const selectedSubject = subjectById.get(form.subjectId) ?? null;
  const selectedChapter = chapterById.get(form.chapterId) ?? null;

  const enrichedRecords = useMemo<ImportantQuestionView[]>(() => {
    return records.map((record) => {
      const subject = subjectById.get(record.subject_id);
      const chapter = chapterById.get(record.chapter_id);

      return {
        ...record,
        subjectName: subject?.subject_name ?? "Unknown Subject",
        standard: subject?.standard ?? null,
        chapterName: chapter?.name ?? "Unknown Chapter",
      };
    });
  }, [chapterById, records, subjectById]);

  const filteredRecords = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();

    return enrichedRecords.filter((item) => {
      if (listSubjectFilter !== "all" && item.subject_id !== listSubjectFilter) {
        return false;
      }
      if (!query) return true;

      return (
        item.question.toLowerCase().includes(query) ||
        item.subjectName.toLowerCase().includes(query) ||
        item.chapterName.toLowerCase().includes(query)
      );
    });
  }, [enrichedRecords, listSubjectFilter, searchTerm]);

  const canSubmit =
    Boolean(form.subjectId) &&
    Boolean(form.chapterId) &&
    Boolean(form.question.trim()) &&
    Boolean(form.category);

  const handleSubjectChange = (subjectId: string) => {
    setErrorMessage(null);
    setSuccessMessage(null);
    setForm((current) => ({
      ...current,
      subjectId,
      chapterId: "",
    }));
  };

  const handleStandardFilterChange = (nextStandard: string) => {
    setStandardFilter(nextStandard);
    setErrorMessage(null);
    setSuccessMessage(null);

    if (
      nextStandard !== "all" &&
      selectedSubject &&
      selectedSubject.standard !== nextStandard
    ) {
      setForm((current) => ({
        ...current,
        subjectId: "",
        chapterId: "",
      }));
    }
  };

  const handleSave = async () => {
    const trimmedQuestion = form.question.trim();

    if (!form.subjectId || !form.chapterId || !trimmedQuestion || !form.category) {
      setErrorMessage("Please select subject, chapter, category, and enter a question.");
      return;
    }

    setSaving(true);
    setErrorMessage(null);
    setSuccessMessage(null);
    restoreAdminHeaders();

    const payload = {
      subject_id: form.subjectId,
      chapter_id: form.chapterId,
      question: trimmedQuestion,
      category: form.category,
      storage_path: form.storagePath.trim() || null,
    };

    if (editingId !== null) {
      const { error } = await supabase
        .from(IMPORTANT_QUESTION_TABLE)
        .update(payload)
        .eq("id", editingId);

      if (error) {
        setErrorMessage(error.message || "Failed to update important question.");
        setSaving(false);
        return;
      }

      setSuccessMessage("Important question updated in database.");
      setEditingId(null);
      setForm(initialFormState());
    } else {
      const { error } = await supabase
        .from(IMPORTANT_QUESTION_TABLE)
        .insert([payload]);

      if (error) {
        setErrorMessage(error.message || "Failed to save important question.");
        setSaving(false);
        return;
      }

      setSuccessMessage("Important question saved to database.");
      setForm((current) => ({
        ...current,
        question: "",
      }));
    }

    await loadData();
    setSaving(false);
  };

  const handleEdit = (item: ImportantQuestionView) => {
    setErrorMessage(null);
    setSuccessMessage(null);
    setEditingId(item.id);
    if (item.standard && standardFilter !== "all" && standardFilter !== item.standard) {
      setStandardFilter("all");
    }
    setForm({
      subjectId: item.subject_id,
      chapterId: item.chapter_id,
      question: item.question,
      category: item.category ?? "",
      storagePath: item.storage_path ?? "",
    });
  };

  const handleDelete = async (id: number | string) => {
    const confirmed = globalThis.confirm(
      "Do you want to delete this important question?"
    );
    if (!confirmed) return;

    setDeletingId(id);
    setErrorMessage(null);
    setSuccessMessage(null);
    restoreAdminHeaders();

    const { error } = await supabase
      .from(IMPORTANT_QUESTION_TABLE)
      .delete()
      .eq("id", id);

    if (error) {
      setErrorMessage(error.message || "Failed to delete important question.");
      setDeletingId(null);
      return;
    }

    if (editingId === id) {
      setEditingId(null);
      setForm(initialFormState());
    }

    setSuccessMessage("Important question deleted.");
    await loadData();
    setDeletingId(null);
  };

  const handleReset = () => {
    setEditingId(null);
    setForm(initialFormState());
    setErrorMessage(null);
    setSuccessMessage(null);
  };

  const uniqueSubjectsCount = new Set(records.map((item) => item.subject_id)).size;
  const uniqueChaptersCount = new Set(records.map((item) => item.chapter_id)).size;

  return (
    <>
      <header className="rounded-[2rem] border border-slate-200 bg-gradient-to-r from-white via-sky-50 to-cyan-50 p-6 shadow-[0_24px_70px_rgba(15,23,42,0.06)] lg:p-8">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.35em] text-sky-600">
              Important Questions
            </p>
            <div className="mt-4 flex items-center gap-4">
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-sky-100 text-sky-700">
                <svg
                  viewBox="0 0 24 24"
                  className="h-7 w-7"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                >
                  <path
                    d="M12 3l2.4 4.9 5.4.8-3.9 3.8.9 5.4L12 15.3l-4.8 2.6.9-5.4-3.9-3.8 5.4-.8L12 3Z"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>
              <div>
                <h2 className="text-3xl font-bold text-slate-900">
                  Important Question
                </h2>
                <p className="mt-2 max-w-3xl text-sm text-slate-600">
                  Choose subject name, chapter name, and push important questions to Supabase.
                </p>
              </div>
            </div>
          </div>
        </div>
      </header>

      <section className="mt-6 grid gap-4 md:grid-cols-3">
        <article className="rounded-3xl border border-slate-200 bg-white p-5 shadow-[0_18px_40px_rgba(15,23,42,0.05)]">
          <p className="text-sm font-medium text-slate-500">Total Important Questions</p>
          <p className="mt-3 text-3xl font-bold text-slate-900">{records.length}</p>
        </article>
        <article className="rounded-3xl border border-slate-200 bg-white p-5 shadow-[0_18px_40px_rgba(15,23,42,0.05)]">
          <p className="text-sm font-medium text-slate-500">Subjects Covered</p>
          <p className="mt-3 text-3xl font-bold text-slate-900">{uniqueSubjectsCount}</p>
        </article>
        <article className="rounded-3xl border border-slate-200 bg-white p-5 shadow-[0_18px_40px_rgba(15,23,42,0.05)]">
          <p className="text-sm font-medium text-slate-500">Chapters Covered</p>
          <p className="mt-3 text-3xl font-bold text-slate-900">{uniqueChaptersCount}</p>
        </article>
      </section>

      <section className="mt-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-[0_18px_40px_rgba(15,23,42,0.05)]">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-xl font-semibold text-slate-900">
              {editingId !== null ? "Edit Important Question" : "Push Important Question"}
            </h3>
            <p className="mt-1 text-sm text-slate-500">
              Select the subject and chapter, and push the question into `{IMPORTANT_QUESTION_TABLE}`.
            </p>
          </div>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold uppercase tracking-[0.24em] text-slate-500">
            {editingId !== null ? `Editing #${editingId}` : "New Entry"}
          </span>
        </div>

        {standardOptions.length > 0 ? (
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <span className="mr-1 text-xs font-semibold uppercase tracking-[0.2em] text-slate-400">
              Filter Standard:
            </span>
            <button
              type="button"
              onClick={() => handleStandardFilterChange("all")}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                standardFilter === "all"
                  ? "border-sky-300 bg-sky-50 text-[#1c67f6]"
                  : "border-slate-200 bg-white text-slate-600 hover:border-sky-200"
              }`}
            >
              All
            </button>
            {standardOptions.map((std) => (
              <button
                key={std}
                type="button"
                onClick={() => handleStandardFilterChange(std)}
                className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                  standardFilter === std
                    ? "border-sky-300 bg-sky-50 text-[#1c67f6]"
                    : "border-slate-200 bg-white text-slate-600 hover:border-sky-200"
                }`}
              >
                Std {std}
              </button>
            ))}
          </div>
        ) : null}

        <div className="mt-6 grid gap-5 md:grid-cols-2">
          <label className="block">
            <span className="text-sm font-semibold text-slate-700">
              Subject name
            </span>
            <select
              value={form.subjectId}
              onChange={(event) => handleSubjectChange(event.target.value)}
              className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-800 outline-none transition focus:border-sky-300 focus:bg-white"
            >
              <option value="">
                {visibleSubjects.length > 0
                  ? "Select subject"
                  : "No subjects available"}
              </option>
              {visibleSubjects.map((subject) => (
                <option key={subject.id} value={subject.id}>
                  {subject.subject_name}
                  {subject.standard ? ` (Std ${subject.standard})` : ""}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="text-sm font-semibold text-slate-700">
              Chapter name
            </span>
            <select
              value={form.chapterId}
              onChange={(event) => {
                setErrorMessage(null);
                setSuccessMessage(null);
                setForm((current) => ({
                  ...current,
                  chapterId: event.target.value,
                }));
              }}
              disabled={!form.subjectId}
              className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-800 outline-none transition focus:border-sky-300 focus:bg-white disabled:cursor-not-allowed disabled:opacity-60"
            >
              <option value="">
                {!form.subjectId
                  ? "Select subject first"
                  : visibleChapters.length > 0
                  ? "Select chapter"
                  : "No chapters available for this subject"}
              </option>
              {visibleChapters.map((chapter) => (
                <option key={chapter.id} value={chapter.id}>
                  {chapter.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="mt-6">
          <label className="block">
            <span className="text-sm font-semibold text-slate-700">
              Question Push Input Box
            </span>
            <textarea
              rows={4}
              value={form.question}
              onChange={(event) => {
                setErrorMessage(null);
                setSuccessMessage(null);
                setForm((current) => ({
                  ...current,
                  question: event.target.value,
                }));
              }}
              placeholder="Enter important question here..."
              className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-800 outline-none transition focus:border-sky-300 focus:bg-white"
            />
          </label>
        </div>

        <div className="mt-6 max-w-sm">
          <label className="block">
            <span className="text-sm font-semibold text-slate-700">Category</span>
            <select
              value={form.category}
              onChange={(event) => {
                setErrorMessage(null);
                setSuccessMessage(null);
                setForm((current) => ({
                  ...current,
                  category: event.target.value as FormState["category"],
                }));
              }}
              className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-800 outline-none transition focus:border-sky-300 focus:bg-white"
            >
              <option value="">Select category</option>
              {QUESTION_MARK_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="mt-6">
          <label className="block">
            <span className="text-sm font-semibold text-slate-700">
              Notes bucket link <span className="font-normal text-slate-400">(optional)</span>
            </span>
            <input
              type="url"
              value={form.storagePath}
              onChange={(event) => {
                setErrorMessage(null);
                setSuccessMessage(null);
                setForm((current) => ({
                  ...current,
                  storagePath: event.target.value,
                }));
              }}
              placeholder="https://...supabase.co/storage/v1/object/public/..."
              className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-800 outline-none transition focus:border-sky-300 focus:bg-white"
            />
            <span className="mt-2 block text-xs text-slate-500">
              Paste the public Supabase Storage URL for this question&apos;s notes.
            </span>
          </label>
        </div>

        {errorMessage ? (
          <div className="mt-5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
            {errorMessage}
          </div>
        ) : null}

        {successMessage ? (
          <div className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700">
            {successMessage}
          </div>
        ) : null}

        <div className="mt-6 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={!canSubmit || saving}
            className={`rounded-2xl px-6 py-3 text-sm font-semibold transition ${
              canSubmit && !saving
                ? "bg-slate-900 text-white hover:bg-slate-700"
                : "cursor-not-allowed bg-slate-200 text-slate-400"
            }`}
          >
            {saving
              ? "Saving..."
              : editingId !== null
              ? "Update Question"
              : "Push Question"}
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="rounded-2xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition hover:border-sky-200 hover:text-sky-700"
          >
            {editingId !== null ? "Cancel Edit" : "Reset"}
          </button>
        </div>
      </section>

      <section className="mt-6 grid gap-6 xl:grid-cols-[1.35fr_0.65fr]">
        <article className="rounded-3xl border border-slate-200 bg-white p-6 shadow-[0_18px_40px_rgba(15,23,42,0.05)]">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h3 className="text-xl font-semibold text-slate-900">
                Saved Important Questions
              </h3>
              <p className="mt-1 text-sm text-slate-500">
                Showing {filteredRecords.length} of {records.length} questions from `{IMPORTANT_QUESTION_TABLE}`.
              </p>
            </div>
          </div>

          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <input
              type="text"
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder="Search question, subject, chapter..."
              className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-700 outline-none transition focus:border-sky-300 focus:bg-white"
            />
            <select
              value={listSubjectFilter}
              onChange={(event) => setListSubjectFilter(event.target.value)}
              className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-700 outline-none transition focus:border-sky-300 focus:bg-white"
            >
              <option value="all">All Subjects</option>
              {subjects.map((subject) => (
                <option key={subject.id} value={subject.id}>
                  {subject.subject_name}
                  {subject.standard ? ` (Std ${subject.standard})` : ""}
                </option>
              ))}
            </select>
          </div>

          {loading ? (
            <div className="mt-6 rounded-2xl bg-slate-50 p-6 text-sm text-slate-500">
              Loading important questions...
            </div>
          ) : filteredRecords.length > 0 ? (
            <div className="mt-6 space-y-4">
              {filteredRecords.map((item, index) => (
                <div
                  key={item.id}
                  className="rounded-2xl border border-slate-200 bg-slate-50 p-4 transition hover:border-sky-200 hover:bg-white"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#1c67f6] text-xs font-bold text-white">
                        {index + 1}
                      </span>
                      <span className="rounded-full bg-sky-100 px-3 py-1 text-xs font-semibold text-sky-800">
                        {item.subjectName}
                        {item.standard ? ` (Std ${item.standard})` : ""}
                      </span>
                      <span className="rounded-full bg-violet-100 px-3 py-1 text-xs font-semibold text-violet-800">
                        {item.chapterName}
                      </span>
                      {item.category ? (
                        <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">
                          {item.category}
                        </span>
                      ) : null}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleEdit(item)}
                        className="rounded-full bg-sky-100 px-3 py-1 text-xs font-semibold text-sky-700 transition hover:bg-sky-200"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(item.id)}
                        disabled={deletingId === item.id}
                        className="rounded-full bg-rose-100 px-3 py-1 text-xs font-semibold text-rose-700 transition hover:bg-rose-200 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {deletingId === item.id ? "Deleting..." : "Delete"}
                      </button>
                    </div>
                  </div>

                  <p className="mt-3 whitespace-pre-wrap break-words text-base font-medium leading-7 text-slate-800">
                    {item.question}
                  </p>

                  {item.storage_path ? (
                    <a
                      href={item.storage_path}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-3 inline-flex max-w-full break-all text-sm font-semibold text-sky-700 underline hover:text-sky-900"
                    >
                      Open notes link
                    </a>
                  ) : (
                    <p className="mt-3 text-xs font-medium text-amber-600">
                      Notes link not added yet
                    </p>
                  )}

                  <p className="mt-2 text-xs font-medium text-slate-400">
                    Added: {formatDateTime(item.created_at)}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-500">
              No important questions found yet.
            </div>
          )}
        </article>

        <article className="rounded-3xl border border-slate-200 bg-white p-6 shadow-[0_18px_40px_rgba(15,23,42,0.05)]">
          <h3 className="text-xl font-semibold text-slate-900">Section Focus</h3>
          <p className="mt-1 text-sm text-slate-500">
            Database mapping for important questions.
          </p>

          <div className="mt-6 rounded-3xl bg-slate-100 p-5 text-sm leading-7 text-slate-700">
            Saves directly to <span className="font-mono font-semibold">public.{IMPORTANT_QUESTION_TABLE}</span> with <span className="font-mono">subject_id</span>, <span className="font-mono">chapter_id</span>, <span className="font-mono">question</span>, <span className="font-mono">category</span>, and the optional <span className="font-mono">storage_path</span> notes link.
          </div>

          <div className="mt-6 rounded-3xl bg-sky-50 p-5">
            <p className="text-xs font-semibold uppercase tracking-[0.25em] text-sky-700">
              Current Selection
            </p>
            <p className="mt-3 text-base font-semibold text-slate-900">
              {selectedSubject ? selectedSubject.subject_name : "No subject selected"}
            </p>
            <p className="mt-1 text-sm text-slate-600">
              {selectedChapter ? selectedChapter.name : "No chapter selected"}
            </p>
          </div>
        </article>
      </section>
    </>
  );
}

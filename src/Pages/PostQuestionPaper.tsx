import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabaseClient";

type SubjectRecord = {
  id: string;
  subjectName: string;
  standard: string | null;
};

type ChapterRecord = {
  id: string;
  chapterName: string;
  subjectId: string | null;
  subjectName: string | null;
  standard: string | null;
};

type QuestionPaperRecord = {
  id: string;
  title: string;
  subjectName: string;
  chapterName: string;
  category: string | null;
  imageUrl: string;
  year: string | null;
  createdAt: string | null;
};

const questionPaperCategoryValues = [
  "Short Answer",
  "Detail Answer",
  "Answer in Detail",
  "Brief Answer",
  "Answer Briefly",
  "Very Short Answer",
  "Detail",
  "Numerical Problem",
  "Hot Questions",
  "Exercise",
  "Example",
] as const;
type QuestionPaperCategory =
  | ""
  | (typeof questionPaperCategoryValues)[number];

type FormState = {
  standard: string;
  subjectId: string;
  chapterId: string;
  category: QuestionPaperCategory;
  year: string;
  imageUrl: string;
};

const questionPaperTableName = "question_paper";

const categoryOptions: Array<{ value: QuestionPaperCategory; label: string }> = [
  { value: "", label: "NULL" },
  ...questionPaperCategoryValues.map((category) => ({
    value: category,
    label: category,
  })),
];

const getTextValue = (value: unknown): string => {
  if (typeof value !== "string") return "";
  return value.trim();
};

const getSubjectNameFromRow = (row: Record<string, unknown>): string => {
  return (
    getTextValue(row.subject_name) ||
    getTextValue(row.subjectName) ||
    getTextValue(row.subject) ||
    getTextValue(row.name) ||
    getTextValue(row.title)
  );
};

const getChapterNameFromRow = (row: Record<string, unknown>): string => {
  return (
    getTextValue(row.chapter_name) ||
    getTextValue(row.chapterName) ||
    getTextValue(row.chapter) ||
    getTextValue(row.name) ||
    getTextValue(row.title)
  );
};

const getQuestionPaperImageFromRow = (row: Record<string, unknown>): string => {
  return getTextValue(row.file_url);
};

const getQuestionPaperYearFromRow = (row: Record<string, unknown>): string => {
  return getTextValue(row.year);
};

const getQuestionPaperCategoryFromRow = (
  row: Record<string, unknown>,
): string => {
  return getTextValue(row.category);
};

const newFormState = (): FormState => ({
  standard: "",
  subjectId: "",
  chapterId: "",
  category: "",
  year: "",
  imageUrl: "",
});

export default function PostQuestionPaper() {
  const [formState, setFormState] = useState<FormState>(newFormState);
  const [subjectRecords, setSubjectRecords] = useState<SubjectRecord[]>([]);
  const [chapterRecords, setChapterRecords] = useState<ChapterRecord[]>([]);
  const [papers, setPapers] = useState<QuestionPaperRecord[]>([]);
  const [saving, setSaving] = useState(false);
  const [deletingPaperId, setDeletingPaperId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeTable, setActiveTable] = useState<string | null>(null);

  const loadPageData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);

    const [subjectsRes, chaptersRes] = await Promise.all([
      supabase.from("subjects").select("*"),
      supabase.from("chapters").select("*"),
    ]);

    if (subjectsRes.error) {
      setLoadError(subjectsRes.error.message);
      setLoading(false);
      return;
    }

    if (chaptersRes.error) {
      setLoadError(chaptersRes.error.message);
      setLoading(false);
      return;
    }

    const mappedSubjects: SubjectRecord[] = (subjectsRes.data ?? [])
      .map((row) => {
        const id = typeof row.id === "string" ? row.id : "";
        const subjectName = getSubjectNameFromRow(row);
        const standard =
          row.standard !== null && row.standard !== undefined
            ? String(row.standard)
            : null;

        return { id, subjectName, standard };
      })
      .filter((subject) => subject.id && subject.subjectName);

    const mappedChapters: ChapterRecord[] = (chaptersRes.data ?? [])
      .map((row) => {
        const id = typeof row.id === "string" ? row.id : "";
        const chapterName = getChapterNameFromRow(row);
        const subjectId =
          typeof row.subject_id === "string" ? row.subject_id : null;
        const subjectName = getSubjectNameFromRow(row) || null;
        const standard =
          row.standard !== null && row.standard !== undefined
            ? String(row.standard)
            : null;

        return { id, chapterName, subjectId, subjectName, standard };
      })
      .filter((chapter) => chapter.id && chapter.chapterName);

    let papersError: string | null = null;
    let detectedTable: string | null = null;
    let loadedRows: Record<string, unknown>[] = [];

    const response = await supabase
      .from(questionPaperTableName)
      .select("*")
      .order("created_at", { ascending: false });

    if (!response.error) {
      detectedTable = questionPaperTableName;
      loadedRows = (response.data ?? []) as Record<string, unknown>[];
      papersError = null;
    } else {
      papersError = response.error.message;
    }

    const mappedPapers: QuestionPaperRecord[] = loadedRows
      .map((row) => {
        const id = typeof row.id === "string" ? row.id : "";
        if (!id) return null;

        const subjectId =
          typeof row.subject_id === "string" ? row.subject_id : null;
        const chapterId =
          typeof row.chapter_id === "string" ? row.chapter_id : null;

        const subjectMatch = mappedSubjects.find((item) => item.id === subjectId);
        const chapterMatch = mappedChapters.find((item) => item.id === chapterId);

        return {
          id,
          title: `${
            subjectMatch?.subjectName || getSubjectNameFromRow(row) || "Unknown subject"
          } - ${
            chapterMatch?.chapterName || getChapterNameFromRow(row) || "Unknown chapter"
          }`,
          subjectName:
            subjectMatch?.subjectName || getSubjectNameFromRow(row) || "Unknown subject",
          chapterName:
            chapterMatch?.chapterName || getChapterNameFromRow(row) || "Unknown chapter",
          category: getQuestionPaperCategoryFromRow(row) || null,
          imageUrl: getQuestionPaperImageFromRow(row),
          year: getQuestionPaperYearFromRow(row) || null,
          createdAt:
            typeof row.created_at === "string" ? row.created_at : null,
        };
      })
      .filter((paper): paper is QuestionPaperRecord => paper !== null);

    setSubjectRecords(mappedSubjects);
    setChapterRecords(mappedChapters);
    setPapers(mappedPapers);
    setActiveTable(detectedTable);
    setLoadError(papersError);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadPageData();
  }, [loadPageData]);

  const selectedSubject =
    subjectRecords.find((subject) => subject.id === formState.subjectId) ?? null;

  const visibleSubjects = useMemo(() => {
    if (!formState.standard) return subjectRecords;

    return subjectRecords.filter(
      (subject) => subject.standard === formState.standard,
    );
  }, [formState.standard, subjectRecords]);

  const filteredChapters = useMemo(() => {
    if (!selectedSubject) return [];

    const chaptersBySubject = chapterRecords.filter((chapter) => {
      if (chapter.subjectId) return chapter.subjectId === selectedSubject.id;
      if (chapter.subjectName) {
        return (
          chapter.subjectName.toLowerCase() ===
          selectedSubject.subjectName.toLowerCase()
        );
      }
      return false;
    });

    const standardMatched = chaptersBySubject.filter(
      (chapter) =>
        !selectedSubject.standard ||
        !chapter.standard ||
        chapter.standard === selectedSubject.standard,
    );

    return standardMatched.length > 0 ? standardMatched : chaptersBySubject;
  }, [chapterRecords, selectedSubject]);

  const selectedChapter =
    filteredChapters.find((chapter) => chapter.id === formState.chapterId) ?? null;

  const canSubmit =
    formState.subjectId &&
    formState.chapterId &&
    formState.year.trim() &&
    formState.imageUrl.trim();

  const saveQuestionPaper = async () => {
    if (!canSubmit || !selectedSubject || !selectedChapter) return;

    setSaving(true);

    try {
      const imageUrl = formState.imageUrl.trim();

      let insertedRow: Record<string, unknown> | null = null;
      let detectedTableName = activeTable;
      let insertError: string | null = null;
      const paperId = crypto.randomUUID();

      const payload: Record<string, unknown> = {
        id: paperId,
        subject_id: selectedSubject.id,
        chapter_id: selectedChapter.id,
        category: formState.category || null,
        year: formState.year,
        file_url: imageUrl,
      };

      const response = await supabase
        .from(questionPaperTableName)
        .insert([payload])
        .select()
        .single();

      if (!response.error && response.data) {
        insertedRow = response.data as Record<string, unknown>;
        detectedTableName = questionPaperTableName;
        insertError = null;
      } else {
        insertError = response.error?.message ?? insertError;
      }

      if (!insertedRow || !detectedTableName) {
        throw new Error(insertError ?? "Failed to save question paper.");
      }

      setActiveTable(detectedTableName);
      setPapers((current) => [
        {
          id: typeof insertedRow.id === "string" ? insertedRow.id : crypto.randomUUID(),
          title: `${selectedSubject.subjectName} - ${selectedChapter.chapterName}`,
          subjectName: selectedSubject.subjectName,
          chapterName: selectedChapter.chapterName,
          category: getQuestionPaperCategoryFromRow(insertedRow) || null,
          imageUrl: getQuestionPaperImageFromRow(insertedRow) || imageUrl,
          year: getQuestionPaperYearFromRow(insertedRow) || formState.year,
          createdAt:
            typeof insertedRow.created_at === "string"
              ? insertedRow.created_at
              : new Date().toISOString(),
        },
        ...current,
      ]);

      setFormState(newFormState());
      loadPageData();
      alert("Question paper uploaded successfully.");
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Failed to save question paper.";
      alert(message);
    } finally {
      setSaving(false);
    }
  };

  const deleteQuestionPaper = async (paperId: string) => {
    const confirmed = window.confirm(
      "Do you want to delete this question paper?",
    );
    if (!confirmed) return;

    setDeletingPaperId(paperId);

    try {
      const { error } = await supabase
        .from(questionPaperTableName)
        .delete()
        .eq("id", paperId);

      if (error) {
        throw new Error(error.message);
      }

      setPapers((current) => current.filter((paper) => paper.id !== paperId));
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Failed to delete question paper.";
      alert(message);
    } finally {
      setDeletingPaperId(null);
    }
  };

  const totalUploads = papers.length;
  const pendingReview = papers.length > 0 ? Math.min(6, papers.length) : 0;
  const totalSubjects = new Set(papers.map((paper) => paper.subjectName)).size;

  return (
    <>
      <header className="rounded-[2rem] border border-slate-200 bg-gradient-to-r from-white via-sky-50 to-cyan-50 p-6 shadow-[0_24px_70px_rgba(15,23,42,0.06)] lg:p-8">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.35em] text-sky-600">
              Question Paper Upload
            </p>
            <div className="mt-4 flex items-center gap-4">
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-sky-100 text-sky-700">
                <svg viewBox="0 0 24 24" className="h-7 w-7">
                  <path
                    d="M8 3h6l4 4v11a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm6 0v4h4M9 11h6M9 15h6"
                    fill="none"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="1.8"
                  />
                </svg>
              </span>
              <div>
                <h2 className="text-3xl font-bold text-slate-900">
                  Post Question Paper
                </h2>
                <p className="mt-2 max-w-3xl text-sm text-slate-600">
                  Select the subject, choose the subject-wise chapter, upload the
                  question paper image, and save it into Supabase.
                </p>
              </div>
            </div>
          </div>
        </div>
      </header>

      <section className="mt-6 grid gap-4 md:grid-cols-3">
        <article className="rounded-3xl border border-slate-200 bg-white p-5 shadow-[0_18px_40px_rgba(15,23,42,0.05)]">
          <p className="text-sm font-medium text-slate-500">Files Uploaded</p>
          <p className="mt-3 text-3xl font-bold text-slate-900">{totalUploads}</p>
        </article>
        <article className="rounded-3xl border border-slate-200 bg-white p-5 shadow-[0_18px_40px_rgba(15,23,42,0.05)]">
          <p className="text-sm font-medium text-slate-500">Pending Review</p>
          <p className="mt-3 text-3xl font-bold text-slate-900">{pendingReview}</p>
        </article>
        <article className="rounded-3xl border border-slate-200 bg-white p-5 shadow-[0_18px_40px_rgba(15,23,42,0.05)]">
          <p className="text-sm font-medium text-slate-500">Subjects Covered</p>
          <p className="mt-3 text-3xl font-bold text-slate-900">{totalSubjects}</p>
        </article>
      </section>

      <section className="mt-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-[0_18px_40px_rgba(15,23,42,0.05)]">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-xl font-semibold text-slate-900">
              Upload Question Paper
            </h3>
            <p className="mt-1 text-sm text-slate-500">
              Subjects come from the `subjects` table and chapters come from the
              `chapters` table based on the selected subject.
            </p>
          </div>
          {selectedSubject?.standard ? (
            <span className="rounded-full bg-sky-100 px-3 py-1 text-xs font-semibold uppercase tracking-[0.24em] text-sky-700">
              Standard {selectedSubject.standard}
            </span>
          ) : null}
        </div>

        <div className="mt-6 grid gap-5 md:grid-cols-2">
          <label className="block">
            <span className="text-sm font-semibold text-slate-700">
              Standard
            </span>
            <select
              value={formState.standard}
              onChange={(event) =>
                setFormState((current) => ({
                  ...current,
                  standard: event.target.value,
                  subjectId: "",
                  chapterId: "",
                }))
              }
              className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-800 outline-none transition focus:border-sky-300 focus:bg-white"
            >
              <option value="">Select standard</option>
              <option value="10">10</option>
              <option value="12">12</option>
            </select>
          </label>

          <label className="block">
            <span className="text-sm font-semibold text-slate-700">
              Subject
            </span>
            <select
              value={formState.subjectId}
              onChange={(event) =>
                setFormState((current) => ({
                  ...current,
                  subjectId: event.target.value,
                  chapterId: "",
                }))
              }
              disabled={!formState.standard}
              className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-800 outline-none transition focus:border-sky-300 focus:bg-white"
            >
              <option value="">
                {formState.standard ? "Select subject" : "Select standard first"}
              </option>
              {visibleSubjects.map((subject) => (
                <option key={subject.id} value={subject.id}>
                  {subject.subjectName}
                  {subject.standard ? ` - Standard ${subject.standard}` : ""}
                </option>
              ))}
            </select>
            {formState.standard ? (
              <p className="mt-2 text-xs text-slate-500">
                Showing {visibleSubjects.length} subject
                {visibleSubjects.length === 1 ? "" : "s"} for standard{" "}
                {formState.standard}.
              </p>
            ) : null}
          </label>

          <label className="block">
            <span className="text-sm font-semibold text-slate-700">Year</span>
            <input
              type="date"
              value={formState.year}
              onChange={(event) =>
                setFormState((current) => ({
                  ...current,
                  year: event.target.value,
                }))
              }
              className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-800 outline-none transition focus:border-sky-300 focus:bg-white"
            />
          </label>

          <label className="block">
            <span className="text-sm font-semibold text-slate-700">
              Category
            </span>
            <select
              value={formState.category}
              onChange={(event) =>
                setFormState((current) => ({
                  ...current,
                  category: event.target.value as QuestionPaperCategory,
                }))
              }
              className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-800 outline-none transition focus:border-sky-300 focus:bg-white"
            >
              {categoryOptions.map((option) => (
                <option key={option.value || "null"} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="text-sm font-semibold text-slate-700">
              Chapter
            </span>
            <select
              value={formState.chapterId}
              onChange={(event) =>
                setFormState((current) => ({
                  ...current,
                  chapterId: event.target.value,
                }))
              }
              disabled={!selectedSubject}
              className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-800 outline-none transition focus:border-sky-300 focus:bg-white disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400"
            >
              <option value="">
                {selectedSubject ? "Select chapter" : "Select subject first"}
              </option>
              {filteredChapters.map((chapter) => (
                <option key={chapter.id} value={chapter.id}>
                  {chapter.chapterName}
                </option>
              ))}
            </select>
            {selectedSubject ? (
              <p className="mt-2 text-xs text-slate-500">
                Showing {filteredChapters.length} chapter
                {filteredChapters.length === 1 ? "" : "s"} for{" "}
                {selectedSubject.subjectName}.
              </p>
            ) : null}
          </label>

          <label className="block">
            <span className="text-sm font-semibold text-slate-700">
              Image URL
            </span>
            <input
              type="url"
              value={formState.imageUrl}
              onChange={(event) =>
                setFormState((current) => ({
                  ...current,
                  imageUrl: event.target.value,
                }))
              }
              placeholder="https://example.com/question-paper.jpg"
              className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-800 outline-none transition focus:border-sky-300 focus:bg-white"
            />
            <p className="mt-2 text-xs text-slate-500">
              Paste the image URL here. Only this URL is stored in
              `question_paper.file_url`.
            </p>
          </label>
        </div>

        {formState.imageUrl.trim() ? (
          <div className="mt-6 rounded-3xl border border-slate-200 bg-slate-50 p-4">
            <p className="text-sm font-medium text-slate-700">
              Image URL preview
            </p>
            <textarea
              readOnly
              value={formState.imageUrl}
              className="mt-2 h-24 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600 outline-none"
            />
            <div className="mt-4 overflow-hidden rounded-2xl border border-slate-200 bg-white">
              <img
                src={formState.imageUrl}
                alt="Question paper preview"
                className="max-h-64 w-full object-contain"
              />
            </div>
          </div>
        ) : null}

        <div className="mt-6 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={saveQuestionPaper}
            disabled={!canSubmit || saving}
            className={`rounded-2xl px-5 py-3 text-sm font-semibold transition ${
              canSubmit && !saving
                ? "bg-slate-900 text-white hover:bg-slate-700"
                : "cursor-not-allowed bg-slate-200 text-slate-400"
            }`}
          >
            {saving ? "Saving..." : "Save question paper"}
          </button>
          <button
            type="button"
            onClick={() => {
              setFormState(newFormState());
            }}
            className="rounded-2xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition hover:border-sky-200 hover:text-sky-700"
          >
            Reset
          </button>
        </div>

        {loadError ? (
          <div className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            Supabase message: {loadError}
          </div>
        ) : null}
      </section>

      <section className="mt-6 grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
        <article className="rounded-3xl border border-slate-200 bg-white p-6 shadow-[0_18px_40px_rgba(15,23,42,0.05)]">
          <h3 className="text-xl font-semibold text-slate-900">
            Uploaded Question Papers
          </h3>
          <p className="mt-1 text-sm text-slate-500">
            Recently saved question papers from the Supabase table.
          </p>

          {loading ? (
            <div className="mt-6 rounded-2xl bg-slate-50 p-5 text-sm text-slate-500">
              Loading question paper data...
            </div>
          ) : papers.length > 0 ? (
            <div className="mt-6 space-y-4">
              {papers.map((paper, index) => (
                <div
                  key={paper.id}
                  className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-slate-50 p-4 md:flex-row"
                >
                  <div className="flex items-start gap-4 md:min-w-0 md:flex-1">
                    <span className="mt-1 flex h-8 w-8 items-center justify-center rounded-full bg-sky-600 text-sm font-semibold text-white">
                      {index + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <p className="break-words text-lg font-semibold text-slate-900">
                          {paper.title}
                        </p>
                        <button
                          type="button"
                          onClick={() => deleteQuestionPaper(paper.id)}
                          disabled={deletingPaperId === paper.id}
                          className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                            deletingPaperId === paper.id
                              ? "cursor-not-allowed bg-slate-200 text-slate-400"
                              : "bg-rose-100 text-rose-700 hover:bg-rose-200"
                          }`}
                        >
                          {deletingPaperId === paper.id ? "Deleting..." : "Delete"}
                        </button>
                      </div>
                      <p className="mt-1 text-sm text-slate-600">
                        {paper.subjectName} | {paper.chapterName}
                      </p>
                      <p className="mt-1 text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
                        {paper.category ?? "NULL"}
                      </p>
                      {paper.year ? (
                        <p className="mt-1 text-xs font-semibold uppercase tracking-[0.18em] text-sky-700">
                          {paper.year}
                        </p>
                      ) : null}
                      {paper.createdAt ? (
                        <p className="mt-1 text-xs uppercase tracking-[0.18em] text-slate-400">
                          {new Date(paper.createdAt).toLocaleString()}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  {paper.imageUrl ? (
                    <a
                      href={paper.imageUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="overflow-hidden rounded-2xl border border-slate-200 bg-white md:w-40"
                    >
                      <img
                        src={paper.imageUrl}
                        alt={paper.title}
                        className="h-32 w-full object-cover"
                      />
                    </a>
                  ) : null}
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-6 rounded-2xl bg-slate-50 p-5 text-sm text-slate-500">
              No question paper saved yet.
            </div>
          )}
        </article>

        <article className="rounded-3xl border border-slate-200 bg-white p-6 shadow-[0_18px_40px_rgba(15,23,42,0.05)]">
          <h3 className="text-xl font-semibold text-slate-900">Section Focus</h3>
          <p className="mt-1 text-sm text-slate-500">
            What this admin section is handling right now.
          </p>

          <div className="mt-6 rounded-3xl bg-slate-100 p-5">
            <p className="text-base leading-7 text-slate-700">
              Subject dropdown values are loaded from `subjects`, chapter values
              are filtered from `chapters`, and the pasted image URL is saved in
              `question_paper.file_url` for frontend display.
            </p>
          </div>

          <div className="mt-6 rounded-3xl bg-sky-50 p-5">
            <p className="text-sm font-semibold uppercase tracking-[0.25em] text-sky-700">
              Current Selection
            </p>
            <p className="mt-3 text-lg font-semibold text-slate-900">
              {selectedSubject && selectedChapter
                ? `${selectedSubject.subjectName} - ${selectedChapter.chapterName}`
                : "Choose subject and chapter"}
            </p>
          </div>
        </article>
      </section>
    </>
  );
}

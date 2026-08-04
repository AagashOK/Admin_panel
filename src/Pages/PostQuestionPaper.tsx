import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabaseClient";

type SubjectRecord = {
  id: string;
  subjectName: string;
  standard: string | null;
};

type QuestionPaperRecord = {
  id: string;
  title: string;
  subjectName: string;
  imageUrl: string;
  year: string | null;
  createdAt: string | null;
};

type FormState = {
  standard: string;
  subjectId: string;
  year: string;
  imageUrl: string;
};

const questionPaperTableName = "question_paper";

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

const getQuestionPaperImageFromRow = (row: Record<string, unknown>): string => {
  return getTextValue(row.file_url);
};

const getQuestionPaperYearFromRow = (row: Record<string, unknown>): string => {
  if (typeof row.year === "number") return String(row.year);
  return getTextValue(row.year);
};

const newFormState = (): FormState => ({
  standard: "",
  subjectId: "",
  year: "",
  imageUrl: "",
});

export default function PostQuestionPaper() {
  const [formState, setFormState] = useState<FormState>(newFormState);
  const [subjectRecords, setSubjectRecords] = useState<SubjectRecord[]>([]);
  const [papers, setPapers] = useState<QuestionPaperRecord[]>([]);
  const [saving, setSaving] = useState(false);
  const [deletingPaperId, setDeletingPaperId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeTable, setActiveTable] = useState<string | null>(null);

  const loadPageData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);

    const subjectsRes = await supabase.from("subjects").select("*");

    if (subjectsRes.error) {
      setLoadError(subjectsRes.error.message);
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

        const subjectMatch = mappedSubjects.find((item) => item.id === subjectId);
        const subjectName =
          subjectMatch?.subjectName || getSubjectNameFromRow(row) || "Unknown subject";
        const paperYear = getQuestionPaperYearFromRow(row);

        return {
          id,
          title: paperYear ? `${subjectName} (${paperYear})` : subjectName,
          subjectName,
          imageUrl: getQuestionPaperImageFromRow(row),
          year: paperYear || null,
          createdAt:
            typeof row.created_at === "string" ? row.created_at : null,
        };
      })
      .filter((paper): paper is QuestionPaperRecord => paper !== null);

    setSubjectRecords(mappedSubjects);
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

  const canSubmit =
    formState.subjectId &&
    formState.year.trim() &&
    formState.imageUrl.trim();

  const saveQuestionPaper = async () => {
    if (!canSubmit || !selectedSubject) return;

    setSaving(true);

    try {
      const imageUrl = formState.imageUrl.trim();
      const paperId = crypto.randomUUID();
      const yearNum = parseInt(formState.year, 10);
      const parsedYear = Number.isNaN(yearNum) ? formState.year : yearNum;

      const payload: Record<string, unknown> = {
        id: paperId,
        subject_id: selectedSubject.id,
        year: parsedYear,
        file_url: imageUrl,
      };

      if (formState.standard) {
        const stdNum = parseInt(formState.standard, 10);
        payload.standard = Number.isNaN(stdNum) ? formState.standard : stdNum;
      }

      let insertedRow: Record<string, unknown> | null = null;
      let detectedTableName = activeTable;
      let insertError: string | null = null;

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
          title: `${selectedSubject.subjectName} (${formState.year})`,
          subjectName: selectedSubject.subjectName,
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
                  Select standard and subject, enter the year, upload the question paper image, and save into Supabase.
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
              Subjects are loaded from the `subjects` table based on standard.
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
              type="text"
              placeholder="e.g. 2026"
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
              Paste the image URL here. Only this URL is stored in `question_paper.file_url`.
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
                        {paper.subjectName}
                      </p>
                      {paper.year ? (
                        <p className="mt-1 text-xs font-semibold uppercase tracking-[0.18em] text-sky-700">
                          Year: {paper.year}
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
              Subject dropdown values are loaded from `subjects`, and the pasted image URL is saved directly into `question_paper` with `subject_id`, `standard`, `year`, and `file_url`.
            </p>
          </div>

          <div className="mt-6 rounded-3xl bg-sky-50 p-5">
            <p className="text-sm font-semibold uppercase tracking-[0.25em] text-sky-700">
              Current Selection
            </p>
            <p className="mt-3 text-lg font-semibold text-slate-900">
              {selectedSubject
                ? `${selectedSubject.subjectName}`
                : "Choose standard and subject"}
            </p>
          </div>
        </article>
      </section>
    </>
  );
}

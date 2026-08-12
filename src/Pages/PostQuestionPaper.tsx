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
  bucketUrl: string;
  standard: string | null;
  year: string | null;
  district: string | null;
  examType: string | null;
  createdAt: string | null;
};

type FormState = {
  standard: string;
  subjectId: string;
  year: string;
  district: string;
  examType: string;
  bucketUrl: string;
};

const questionPaperTableName = "question_paper";

const defaultDistricts = [
  "Salem",
  "Kanyakumari",
  "Chennai",
  "Coimbatore",
  "Madurai",
  "Erode",
  "Tiruchirappalli",
  "Tirunelveli",
  "Vellore",
  "Thanjavur",
  "Dindigul",
  "Karur",
  "Namakkal",
  "Nilgiris",
  "Ariyalur",
  "Chengalpattu",
  "Cuddalore",
  "Dharmapuri",
  "Kallakurichi",
  "Kanchipuram",
  "Krishnagiri",
  "Mayiladuthurai",
  "Nagapattinam",
  "Perambalur",
  "Pudukkottai",
  "Ramanathapuram",
  "Ranipet",
  "Sivaganga",
  "Tenkasi",
  "Theni",
  "Thoothukudi",
  "Tirupathur",
  "Tiruppur",
  "Tiruvallur",
  "Tiruvannamalai",
  "Tiruvarur",
  "Viluppuram",
  "Virudhunagar",
];

const defaultExamTypes = [
  "First Mid Term",
  "Second Mid Term",
  "Third Mid Term",
  "Quarterly Exam",
  "Half Yearly Exam",
  "First Revision Test",
  "Second Revision Test",
  "Revision Test 3",
  "Model Exam",
  "Public Exam",
  "Annual Exam",
  "Unit Test",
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

const getQuestionPaperBucketUrlFromRow = (row: Record<string, unknown>): string => {
  return getTextValue(row.file_url);
};

const getQuestionPaperStandardFromRow = (row: Record<string, unknown>): string | null => {
  if (row.standard !== null && row.standard !== undefined && row.standard !== "") {
    return String(row.standard);
  }
  return null;
};

const getQuestionPaperYearFromRow = (row: Record<string, unknown>): string => {
  if (typeof row.year === "number") return String(row.year);
  return getTextValue(row.year);
};

const getQuestionPaperDistrictFromRow = (row: Record<string, unknown>): string => {
  return (
    getTextValue(row.districts) ||
    getTextValue(row.district) ||
    getTextValue(row.district_name)
  );
};

const getQuestionPaperExamTypeFromRow = (row: Record<string, unknown>): string => {
  return (
    getTextValue(row.exam_type) ||
    getTextValue(row.examType) ||
    getTextValue(row.exam_type_enum)
  );
};

const newFormState = (): FormState => ({
  standard: "",
  subjectId: "",
  year: "",
  district: "",
  examType: "",
  bucketUrl: "",
});

export default function PostQuestionPaper() {
  const [formState, setFormState] = useState<FormState>(newFormState);
  const [isCustomDistrict, setIsCustomDistrict] = useState(false);
  const [isCustomExamType, setIsCustomExamType] = useState(false);
  const [subjectRecords, setSubjectRecords] = useState<SubjectRecord[]>([]);
  const [papers, setPapers] = useState<QuestionPaperRecord[]>([]);
  const [saving, setSaving] = useState(false);
  const [deletingPaperId, setDeletingPaperId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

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
    let loadedRows: Record<string, unknown>[] = [];

    const response = await supabase
      .from(questionPaperTableName)
      .select("*")
      .order("created_at", { ascending: false });

    if (!response.error) {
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
        const paperStandard =
          getQuestionPaperStandardFromRow(row) || subjectMatch?.standard || null;
        const paperYear = getQuestionPaperYearFromRow(row);
        const district = getQuestionPaperDistrictFromRow(row);
        const examType = getQuestionPaperExamTypeFromRow(row);

        const titleParts = [subjectName];
        if (examType) titleParts.push(`- ${examType}`);
        if (paperYear) titleParts.push(`(${paperYear})`);

        return {
          id,
          title: titleParts.join(" "),
          subjectName,
          bucketUrl: getQuestionPaperBucketUrlFromRow(row),
          standard: paperStandard,
          year: paperYear || null,
          district: district || null,
          examType: examType || null,
          createdAt:
            typeof row.created_at === "string" ? row.created_at : null,
        };
      })
      .filter((paper): paper is QuestionPaperRecord => paper !== null);

    setSubjectRecords(mappedSubjects);
    setPapers(mappedPapers);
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

  const standardOptions = useMemo(() => {
    const fromSubjects = subjectRecords
      .map((s) => s.standard)
      .filter((std): std is string => Boolean(std));
    const fromPapers = papers
      .map((p) => p.standard)
      .filter((std): std is string => Boolean(std));
    const merged = Array.from(new Set(["10", "12", ...fromSubjects, ...fromPapers]));
    return merged.sort((a, b) => {
      const numA = parseInt(a, 10);
      const numB = parseInt(b, 10);
      if (!isNaN(numA) && !isNaN(numB)) return numA - numB;
      return a.localeCompare(b);
    });
  }, [subjectRecords, papers]);

  const districtOptions = useMemo(() => {
    const fromDb = papers
      .map((p) => p.district)
      .filter((d): d is string => Boolean(d));
    const merged = Array.from(new Set([...defaultDistricts, ...fromDb]));
    return merged.sort((a, b) => a.localeCompare(b));
  }, [papers]);

  const examTypeOptions = useMemo(() => {
    const fromDb = papers
      .map((p) => p.examType)
      .filter((e): e is string => Boolean(e));
    const merged = Array.from(new Set([...defaultExamTypes, ...fromDb]));
    return merged;
  }, [papers]);

  const canSubmit =
    Boolean(formState.subjectId) &&
    Boolean(formState.year.trim()) &&
    Boolean(formState.bucketUrl.trim());

  const saveQuestionPaper = async () => {
    if (!canSubmit || !selectedSubject) return;

    setSaving(true);

    try {
      try {
        const savedUserStr = localStorage.getItem("admin_user");
        if (savedUserStr) {
          const parsedUser = JSON.parse(savedUserStr);
          if (parsedUser?.name && parsedUser?.role) {
            const client = supabase as any;
            if (client?.rest) {
              client.rest.headers = {
                ...client.rest.headers,
                "x-admin-username": parsedUser.name,
                "x-admin-role": parsedUser.role,
              };
            }
          }
        }
      } catch {
        // Ignore header restore error
      }

      const bucketUrl = formState.bucketUrl.trim();
      const yearNum = parseInt(formState.year, 10);
      const parsedYear = Number.isNaN(yearNum) ? formState.year : yearNum;

      const selectedStandardVal = formState.standard || selectedSubject.standard || "";
      const stdNum = parseInt(selectedStandardVal, 10);
      const parsedStandard = !Number.isNaN(stdNum) ? stdNum : (selectedStandardVal.trim() || null);

      const basePayload: Record<string, unknown> = {
        subject_id: selectedSubject.id,
        year: parsedYear,
        file_url: bucketUrl,
      };

      if (parsedStandard !== null) {
        basePayload.standard = parsedStandard;
      }

      const primaryPayload: Record<string, unknown> = {
        ...basePayload,
      };

      if (formState.district.trim()) {
        primaryPayload.districts = formState.district.trim();
      }

      if (formState.examType.trim()) {
        primaryPayload.exam_type = formState.examType.trim();
      }

      let insertedRow: Record<string, unknown> | null = null;
      let insertError: string | null = null;

      let response = await supabase
        .from(questionPaperTableName)
        .insert([primaryPayload])
        .select()
        .single();

      if (!response.error && response.data) {
        insertedRow = response.data as Record<string, unknown>;
      } else {
        insertError = response.error?.message ?? null;

        if (formState.district.trim()) {
          const fallbackSingularPayload: Record<string, unknown> = {
            ...basePayload,
            district: formState.district.trim(),
          };
          if (formState.examType.trim()) {
            fallbackSingularPayload.exam_type = formState.examType.trim();
          }

          const altResponse = await supabase
            .from(questionPaperTableName)
            .insert([fallbackSingularPayload])
            .select()
            .single();

          if (!altResponse.error && altResponse.data) {
            insertedRow = altResponse.data as Record<string, unknown>;
            insertError = null;
          }
        }

        if (!insertedRow) {
          const baseResponse = await supabase
            .from(questionPaperTableName)
            .insert([basePayload])
            .select()
            .single();

          if (!baseResponse.error && baseResponse.data) {
            insertedRow = baseResponse.data as Record<string, unknown>;
            insertError = null;
          }
        }
      }

      if (!insertedRow) {
        throw new Error(insertError ?? "Failed to save question paper.");
      }

      const insertedStandard =
        getQuestionPaperStandardFromRow(insertedRow) ||
        (parsedStandard !== null ? String(parsedStandard) : null);
      const insertedDistrict =
        getQuestionPaperDistrictFromRow(insertedRow) || formState.district.trim() || null;
      const insertedExamType =
        getQuestionPaperExamTypeFromRow(insertedRow) || formState.examType.trim() || null;
      const insertedYear =
        getQuestionPaperYearFromRow(insertedRow) || formState.year.trim() || null;

      const titleParts = [selectedSubject.subjectName];
      if (insertedExamType) titleParts.push(`- ${insertedExamType}`);
      if (insertedYear) titleParts.push(`(${insertedYear})`);

      setPapers((current) => [
        {
          id: typeof insertedRow.id === "string" ? insertedRow.id : crypto.randomUUID(),
          title: titleParts.join(" "),
          subjectName: selectedSubject.subjectName,
          bucketUrl: getQuestionPaperBucketUrlFromRow(insertedRow) || bucketUrl,
          standard: insertedStandard,
          year: insertedYear,
          district: insertedDistrict,
          examType: insertedExamType,
          createdAt:
            typeof insertedRow.created_at === "string"
              ? insertedRow.created_at
              : new Date().toISOString(),
        },
        ...current,
      ]);

      setFormState(newFormState());
      setIsCustomDistrict(false);
      setIsCustomExamType(false);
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
                  Select standard, subject, year, district, exam type, and bucket URL to save into Supabase.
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

        <div className="mt-6 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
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
              {standardOptions.map((std) => (
                <option key={std} value={std}>
                  {std}
                </option>
              ))}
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
                  {subject.standard ? ` - ${subject.standard}` : ""}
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
              District
            </span>
            <div className="mt-2 space-y-2">
              <select
                value={
                  isCustomDistrict
                    ? "__custom__"
                    : formState.district
                }
                onChange={(event) => {
                  const val = event.target.value;
                  if (val === "__custom__") {
                    setIsCustomDistrict(true);
                    setFormState((current) => ({ ...current, district: "" }));
                  } else {
                    setIsCustomDistrict(false);
                    setFormState((current) => ({ ...current, district: val }));
                  }
                }}
                className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-800 outline-none transition focus:border-sky-300 focus:bg-white"
              >
                <option value="">Select district (optional)</option>
                {districtOptions.map((dist) => (
                  <option key={dist} value={dist}>
                    {dist}
                  </option>
                ))}
                <option value="__custom__">+ Enter custom district...</option>
              </select>

              {isCustomDistrict ? (
                <input
                  type="text"
                  placeholder="Type district name (e.g. Salem)"
                  value={formState.district}
                  onChange={(event) =>
                    setFormState((current) => ({
                      ...current,
                      district: event.target.value,
                    }))
                  }
                  className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-800 outline-none transition focus:border-sky-400"
                />
              ) : null}
            </div>
          </label>

          <label className="block">
            <span className="text-sm font-semibold text-slate-700">
              Exam Type
            </span>
            <div className="mt-2 space-y-2">
              <select
                value={
                  isCustomExamType
                    ? "__custom__"
                    : formState.examType
                }
                onChange={(event) => {
                  const val = event.target.value;
                  if (val === "__custom__") {
                    setIsCustomExamType(true);
                    setFormState((current) => ({ ...current, examType: "" }));
                  } else {
                    setIsCustomExamType(false);
                    setFormState((current) => ({ ...current, examType: val }));
                  }
                }}
                className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-800 outline-none transition focus:border-sky-300 focus:bg-white"
              >
                <option value="">Select exam type (optional)</option>
                {examTypeOptions.map((exam) => (
                  <option key={exam} value={exam}>
                    {exam}
                  </option>
                ))}
                <option value="__custom__">+ Enter custom exam type...</option>
              </select>

              {isCustomExamType ? (
                <input
                  type="text"
                  placeholder="Type exam type (e.g. First Mid Term)"
                  value={formState.examType}
                  onChange={(event) =>
                    setFormState((current) => ({
                      ...current,
                      examType: event.target.value,
                    }))
                  }
                  className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-800 outline-none transition focus:border-sky-400"
                />
              ) : null}
            </div>
          </label>

          <label className="block lg:col-span-3 md:col-span-2">
            <span className="text-sm font-semibold text-slate-700">
              Bucket URL
            </span>
            <input
              type="text"
              value={formState.bucketUrl}
              onChange={(event) =>
                setFormState((current) => ({
                  ...current,
                  bucketUrl: event.target.value,
                }))
              }
              placeholder="Previous_year_Question_paper/Mathematics/2026/paper.pdf"
              className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-800 outline-none transition focus:border-sky-300 focus:bg-white font-mono text-sm"
            />
            <p className="mt-2 text-xs text-slate-500">
              Paste the bucket URL here. Stored in `question_paper.file_url`.
            </p>
          </label>
        </div>

        {formState.bucketUrl.trim() ? (
          <div className="mt-6 rounded-3xl border border-slate-200 bg-slate-50 p-4">
            <p className="text-sm font-medium text-slate-700">
              Bucket URL preview
            </p>
            <textarea
              readOnly
              value={formState.bucketUrl}
              className="mt-2 h-20 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600 outline-none font-mono"
            />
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
              setIsCustomDistrict(false);
              setIsCustomExamType(false);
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
                  className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-slate-50 p-4 md:flex-row md:items-start md:justify-between"
                >
                  <div className="flex items-start gap-4 min-w-0 flex-1">
                    <span className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sky-600 text-sm font-semibold text-white">
                      {index + 1}
                    </span>
                    <div className="min-w-0 flex-1">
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

                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        {paper.standard ? (
                          <span className="inline-flex items-center gap-1 rounded-lg border border-purple-200 bg-purple-50 px-2.5 py-1 text-xs font-semibold text-purple-800">
                            🎓 Std {paper.standard}
                          </span>
                        ) : null}
                        {paper.district ? (
                          <span className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-800">
                            📍 District: {paper.district}
                          </span>
                        ) : null}
                        {paper.examType ? (
                          <span className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-800">
                            📝 Exam: {paper.examType}
                          </span>
                        ) : null}
                        {paper.year ? (
                          <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">
                            📅 Year: {paper.year}
                          </span>
                        ) : null}
                      </div>

                      {paper.createdAt ? (
                        <p className="mt-2 text-xs uppercase tracking-[0.18em] text-slate-400">
                          {new Date(paper.createdAt).toLocaleString()}
                        </p>
                      ) : null}

                      {paper.bucketUrl ? (
                        <div className="mt-3 flex flex-col gap-1">
                          <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">
                            Bucket URL
                          </span>
                          <span className="break-all rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-mono text-slate-700">
                            {paper.bucketUrl}
                          </span>
                        </div>
                      ) : null}
                    </div>
                  </div>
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
              Subject dropdown values are loaded from `subjects`, and the entered bucket URL, district, and exam type are saved directly into `question_paper` with subject ID, standard, year, and file URL.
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

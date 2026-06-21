import { useEffect, useMemo, useState } from "react";
import { supabase } from "../../lib/supabaseClient";

type Standard = "10th" | "12th";
type StandardFilter = "All" | Standard;
type DbStandard = "10" | "12";

type SubjectRow = {
  id: string;
  standard: DbStandard;
  subject_name: string;
  created_at: string | null;
  updated_at: string | null;
};

type SubjectForm = {
  standard: Standard;
  subject: string;
};

type ChapterCountRow = {
  id: string;
  subject_id: string;
};

type QuestionCountRow = {
  id: string;
  subject_id: string;
};

type VideoCountRow = {
  id: string;
  question_id: string | null;
};

type QuizCountRow = {
  id: string;
  subject_id: string | null;
};

type SubjectCounts = {
  videos: number;
  chapters: number;
  quizzes: number;
};

const standardOptions: Array<{ value: Standard; label: string }> = [
  { value: "10th", label: "10" },
  { value: "12th", label: "12" },
];

const initialForm = (standard: Standard = "10th"): SubjectForm => ({
  standard,
  subject: "",
});

const mapDbStandardToUi = (standard: DbStandard): Standard =>
  standard === "10" ? "10th" : "12th";

const mapUiStandardToDb = (standard: Standard): DbStandard =>
  standard === "10th" ? "10" : "12";

const formatTimestamp = (value: string | null) => {
  if (!value) {
    return "Recently added";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Recently added";
  }

  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

export default function SubjectManager() {
  const [selectedFilter, setSelectedFilter] = useState<StandardFilter>("All");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingSubjectId, setEditingSubjectId] = useState<string | null>(null);
  const [formMessage, setFormMessage] = useState<string>("");
  const [subjects, setSubjects] = useState<SubjectRow[]>([]);
  const [subjectCounts, setSubjectCounts] = useState<
    Record<string, SubjectCounts>
  >({});
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [form, setForm] = useState<SubjectForm>(initialForm());

  const filteredSubjects = useMemo(() => {
    if (selectedFilter === "All") {
      return subjects;
    }

    const dbStandard = mapUiStandardToDb(selectedFilter);
    return subjects.filter(
      (subjectCard) => subjectCard.standard === dbStandard,
    );
  }, [selectedFilter, subjects]);

  const fetchSubjects = async (showLoading = true) => {
    if (showLoading) {
      setIsLoading(true);
    }
    const { data, error } = await supabase
      .from("subjects")
      .select("id, standard, subject_name, created_at, updated_at")
      .order("created_at", { ascending: false });

    if (error) {
      console.error("Supabase subjects fetch error:", error);
      setFormMessage(error.message || "Unable to load subjects.");
      if (showLoading) {
        setIsLoading(false);
      }
      return;
    }

    console.log("Supabase subjects fetched successfully:", data);
    setSubjects((data ?? []) as SubjectRow[]);
    return (data ?? []) as SubjectRow[];
  };

  const fetchSubjectCounts = async (subjectRows: SubjectRow[]) => {
  const [
      { data: chaptersData, error: chaptersError },
      { data: questionsData, error: questionsError },
      { data: videosData, error: videosError },
      { data: quizzesData, error: quizzesError },
    ] = await Promise.all([
      supabase.from("chapters").select("id, subject_id"),
      supabase.from("questions").select("id, subject_id"),
      supabase.from("videos").select("id, question_id"),
      supabase.from("quizzes").select("id, subject_id"),
    ]);

    if (chaptersError || questionsError || videosError || quizzesError) {
      console.error("Subject counts fetch error:", {
        chaptersError,
        questionsError,
        videosError,
        quizzesError,
      });
      setFormMessage(
        chaptersError?.message ||
          questionsError?.message ||
          videosError?.message ||
          quizzesError?.message ||
          "Unable to load subject counts.",
      );
      return;
    }

    const chapterCountBySubject = new Map<string, number>();
    ((chaptersData ?? []) as ChapterCountRow[]).forEach((chapter) => {
      chapterCountBySubject.set(
        chapter.subject_id,
        (chapterCountBySubject.get(chapter.subject_id) ?? 0) + 1,
      );
    });

    const questionSubjectLookup = new Map<string, string>();
    ((questionsData ?? []) as QuestionCountRow[]).forEach((question) => {
      questionSubjectLookup.set(question.id, question.subject_id);
    });

    const videoCountBySubject = new Map<string, number>();
    ((videosData ?? []) as VideoCountRow[]).forEach((video) => {
      if (!video.question_id) {
        return;
      }

      const subjectId = questionSubjectLookup.get(video.question_id);
      if (!subjectId) {
        return;
      }

      videoCountBySubject.set(
        subjectId,
        (videoCountBySubject.get(subjectId) ?? 0) + 1,
      );
    });

    const quizCountBySubject = new Map<string, number>();
    ((quizzesData ?? []) as QuizCountRow[]).forEach((quiz) => {
      if (!quiz.subject_id) {
        return;
      }

      quizCountBySubject.set(
        quiz.subject_id,
        (quizCountBySubject.get(quiz.subject_id) ?? 0) + 1,
      );
    });

    const nextCounts = subjectRows.reduce<Record<string, SubjectCounts>>(
      (accumulator, subjectRow) => {
        accumulator[subjectRow.id] = {
          videos: videoCountBySubject.get(subjectRow.id) ?? 0,
          chapters: chapterCountBySubject.get(subjectRow.id) ?? 0,
          quizzes: quizCountBySubject.get(subjectRow.id) ?? 0,
        };
        return accumulator;
      },
      {},
    );

    setSubjectCounts(nextCounts);
  };

  useEffect(() => {
    const loadData = async () => {
      setIsLoading(true);
      const loadedSubjects = await fetchSubjects();
      await fetchSubjectCounts(loadedSubjects ?? []);
      setIsLoading(false);
    };

    void loadData();
  }, []);

  const openCreateModal = () => {
    setEditingSubjectId(null);
    setForm(initialForm());
    setFormMessage("");
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setEditingSubjectId(null);
    setFormMessage("");
    setIsModalOpen(false);
  };

  const handleFormChange = <K extends keyof SubjectForm>(
    key: K,
    value: SubjectForm[K],
  ) => {
    if (key === "standard") {
      setFormMessage("");
      setForm((current) => ({
        ...current,
        standard: value as Standard,
      }));
      return;
    }

    setFormMessage("");
    setForm((current) => ({ ...current, [key]: value }));
  };

  const handleCreateOrUpdateSubject = async () => {
    if (!form.standard || !form.subject) {
      setFormMessage("Please select both standard and subject.");
      return;
    }

    if (form.standard !== "10th" && form.standard !== "12th") {
      setFormMessage("Standard must be either 10th or 12th.");
      return;
    }

    const dbStandard = mapUiStandardToDb(form.standard);
    const trimmedSubject = form.subject.trim();

    const isDuplicate = subjects.some(
      (subjectCard) =>
        subjectCard.id !== editingSubjectId &&
        subjectCard.standard === dbStandard &&
        subjectCard.subject_name.toLowerCase() === trimmedSubject.toLowerCase(),
    );

    if (isDuplicate) {
      setFormMessage("This subject already exists in Supabase.");
      return;
    }

    const confirmed = globalThis.confirm(
      editingSubjectId
        ? "Do you want to save these subject changes?"
        : "Do you want to add this subject?",
    );

    if (!confirmed) {
      return;
    }

    setIsSubmitting(true);
    setFormMessage("");

    if (editingSubjectId) {
      const { error } = await supabase
        .from("subjects")
        .update({
          standard: dbStandard,
          subject_name: trimmedSubject,
          updated_at: new Date().toISOString(),
        })
        .eq("id", editingSubjectId);

      if (error) {
        console.error("Supabase subjects update error:", error);
        setFormMessage(error.message || "Unable to update subject.");
        setIsSubmitting(false);
        return;
      }

      console.log("Supabase subject updated:", {
        id: editingSubjectId,
        standard: dbStandard,
        subject_name: trimmedSubject,
      });

      setSubjects((current) =>
        current.map((subjectCard) =>
          subjectCard.id === editingSubjectId
            ? {
                ...subjectCard,
                standard: dbStandard,
                subject_name: trimmedSubject,
                updated_at: new Date().toISOString(),
              }
            : subjectCard,
        ),
      );
    } else {
      const { data, error } = await supabase
        .from("subjects")
        .insert({
          standard: dbStandard,
          subject_name: trimmedSubject,
        })
        .select();

      if (error) {
        console.error("Supabase subjects insert error:", error);
        setFormMessage(error.message || "Unable to add subject.");
        setIsSubmitting(false);
        return;
      }

      console.log("Supabase subject inserted:", data);
      if (data && data.length > 0) {
        setSubjects((current) => [...(data as SubjectRow[]), ...current]);
      }
    }

    setSelectedFilter(form.standard);
    setIsSubmitting(false);
    closeModal();

    const refreshedSubjects = await fetchSubjects(false);
    await fetchSubjectCounts(refreshedSubjects ?? []);
  };

  const handleEditSubject = (subjectId: string) => {
    const subjectCard = subjects.find((item) => item.id === subjectId);

    if (!subjectCard) {
      return;
    }

    const confirmed = globalThis.confirm("Do you want to edit this subject?");
    if (!confirmed) {
      return;
    }

    setForm({
      standard: mapDbStandardToUi(subjectCard.standard),
      subject: subjectCard.subject_name,
    });
    setFormMessage("");
    setEditingSubjectId(subjectCard.id);
    setIsModalOpen(true);
  };

  const handleDeleteSubject = async (subjectId: string) => {
    const confirmed = globalThis.confirm("Do you want to delete this subject?");
    if (!confirmed) {
      return;
    }

    const { error } = await supabase
      .from("subjects")
      .delete()
      .eq("id", subjectId);

    if (error) {
      console.error("Supabase subjects delete error:", error);
      const message =
        error.code === "23503"
          ? "This subject is linked to chapters. Delete its chapters first, then delete the subject."
          : error.message || "Unable to delete subject.";
      setFormMessage(message);
      return;
    }

    console.log("Supabase subject deleted:", subjectId);
    setSubjects((current) =>
      current.filter((subjectCard) => subjectCard.id !== subjectId),
    );
    const loadedSubjects = await fetchSubjects(false);
    await fetchSubjectCounts(loadedSubjects ?? []);
  };

  return (
    <div className="min-h-full">
      <div className="mx-auto w-full rounded-[2rem] bg-white p-5 shadow-[0_24px_80px_rgba(15,23,42,0.08)] md:p-7">
        <div className="rounded-[1.8rem] bg-white p-5 shadow-[0_18px_45px_rgba(59,130,246,0.08)]">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.35em] text-[#2d63ea]">
                Select Standard
              </p>
              <div className="mt-4 flex flex-wrap gap-3">
                {(["All", "10th", "12th"] as StandardFilter[]).map(
                  (filterOption) => {
                    const isActive = selectedFilter === filterOption;

                    return (
                      <button
                        key={filterOption}
                        type="button"
                        onClick={() => setSelectedFilter(filterOption)}
                        className={`rounded-full border px-6 py-3 text-lg font-semibold transition ${
                          isActive
                            ? "border-[#9bc2ff] bg-[#dceaff] text-[#2d63ea] shadow-[0_10px_25px_rgba(45,99,234,0.15)]"
                            : "border-slate-200 bg-white text-slate-500 hover:border-sky-200 hover:text-[#2d63ea]"
                        }`}
                      >
                        {filterOption}
                      </button>
                    );
                  },
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={openCreateModal}
              className="self-start rounded-2xl bg-gradient-to-r from-[#2d63ea] to-[#3da2ff] px-6 py-3 text-base font-semibold text-white shadow-[0_16px_40px_rgba(45,99,234,0.28)] transition hover:translate-y-[-1px]"
            >
              Add Subject
            </button>
          </div>

          {formMessage && !isModalOpen ? (
            <div className="mt-6 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-600">
              {formMessage}
            </div>
          ) : null}

          <div className="mt-8 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {isLoading ? (
              <div className="col-span-full rounded-[1.8rem] border border-dashed border-sky-200 bg-[#f7fbff] px-6 py-14 text-center">
                <p className="text-2xl font-bold text-slate-900">
                  Loading subjects...
                </p>
                <p className="mt-2 text-sm text-slate-500">
                  Fetching data directly from Supabase.
                </p>
              </div>
            ) : filteredSubjects.length === 0 ? (
              <div className="col-span-full rounded-[1.8rem] border border-dashed border-sky-200 bg-[#f7fbff] px-6 py-14 text-center">
                <p className="text-2xl font-bold text-slate-900">
                  No subjects added yet
                </p>
                <p className="mt-2 text-sm text-slate-500">
                  Add a subject and it will be stored in Supabase first, then
                  shown here.
                </p>
              </div>
            ) : (
              filteredSubjects.map((subjectCard) => (
                <article
                  key={subjectCard.id}
                  className="grid min-h-[280px] grid-rows-[auto_1fr_auto] gap-4 overflow-hidden rounded-[1.8rem] border-2 border-[#7eb4df] bg-white p-5 shadow-[0_16px_40px_rgba(45,99,234,0.08)]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <span className="rounded-full bg-[#dceaff] px-3 py-1 text-xs font-bold text-[#2d63ea]">
                      {mapDbStandardToUi(subjectCard.standard)}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleDeleteSubject(subjectCard.id)}
                      className="shrink-0 rounded-full bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-500 transition hover:bg-rose-100"
                    >
                      Delete
                    </button>
                  </div>

                  <div className="flex flex-col justify-center px-2 text-center">
                    <h3 className="break-words text-[1.85rem] font-bold leading-[1.15] text-slate-900">
                      {subjectCard.subject_name}
                    </h3>
                    <p className="mt-4 text-sm font-medium text-slate-500">
                      Added on {formatTimestamp(subjectCard.created_at)}
                    </p>
                    <div className="mt-5 rounded-[1.4rem] border border-sky-100 bg-gradient-to-br from-[#f8fbff] to-white p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)]">
                      <p className="text-[11px] font-bold uppercase tracking-[0.28em] text-sky-600">
                        Subject Overview
                      </p>
                      <div className="mt-4 grid grid-cols-3 gap-3 text-left">
                        <div className="min-w-0 rounded-2xl bg-white px-3 py-3 shadow-[0_10px_24px_rgba(15,23,42,0.06)]">
                          <p className="whitespace-nowrap text-[9px] font-semibold uppercase tracking-[0.04em] leading-tight text-slate-400">
                            Chapter
                          </p>
                          <p className="mt-2 text-2xl font-bold text-slate-900">
                            {subjectCounts[subjectCard.id]?.chapters ?? 0}
                          </p>
                        </div>
                        <div className="min-w-0 rounded-2xl bg-white px-3 py-3 shadow-[0_10px_24px_rgba(15,23,42,0.06)]">
                          <p className="whitespace-nowrap text-[9px] font-semibold uppercase tracking-[0.04em] leading-tight text-slate-400">
                            Videos
                          </p>
                          <p className="mt-2 text-2xl font-bold text-slate-900">
                            {subjectCounts[subjectCard.id]?.videos ?? 0}
                          </p>
                        </div>
                        <div className="min-w-0 rounded-2xl bg-white px-3 py-3 shadow-[0_10px_24px_rgba(15,23,42,0.06)]">
                          <p className="whitespace-nowrap text-[9px] font-semibold uppercase tracking-[0.04em] leading-tight text-slate-400">
                            Quizzes
                          </p>
                          <p className="mt-2 text-2xl font-bold text-slate-900">
                            {subjectCounts[subjectCard.id]?.quizzes ?? 0}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-end justify-end">
                    <button
                      type="button"
                      onClick={() => handleEditSubject(subjectCard.id)}
                      className="rounded-full bg-[#dceaff] px-4 py-1.5 text-sm font-semibold text-[#2d63ea] transition hover:bg-[#cbe0ff]"
                    >
                      Edit
                    </button>
                  </div>
                </article>
              ))
            )}
          </div>
        </div>
      </div>

      {isModalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/35 p-4">
          <div className="relative w-full max-w-2xl rounded-[2rem] bg-white p-6 shadow-[0_30px_90px_rgba(15,23,42,0.24)] sm:p-8">
            <button
              type="button"
              onClick={closeModal}
              aria-label="Close add subject form"
              className="absolute right-5 top-5 flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-lg font-bold text-slate-500 transition hover:bg-rose-50 hover:text-rose-500"
            >
              x
            </button>

            <div className="pr-12">
              <p className="text-xs font-bold uppercase tracking-[0.35em] text-[#2d63ea]">
                {editingSubjectId === null ? "Add Subject" : "Edit Subject"}
              </p>
            </div>

            {formMessage ? (
              <div className="mt-6 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-600">
                {formMessage}
              </div>
            ) : null}

            <div className="mt-8 grid gap-5 md:grid-cols-2">
              <label className="block">
                <span className="mb-2 block text-sm font-semibold text-slate-700">
                  Standard
                </span>
                <select
                  value={form.standard}
                  onChange={(event) =>
                    handleFormChange("standard", event.target.value as Standard)
                  }
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-base text-slate-700 outline-none transition focus:border-sky-300 focus:bg-white"
                >
                  {standardOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="mb-2 block text-sm font-semibold text-slate-700">
                  Subject
                </span>
                <input
                  type="text"
                  value={form.subject}
                  onChange={(event) =>
                    handleFormChange("subject", event.target.value)
                  }
                  placeholder="Enter subject name"
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-base text-slate-700 outline-none transition focus:border-sky-300 focus:bg-white"
                />
              </label>
            </div>

            <div className="mt-8 flex justify-end">
              <button
                type="button"
                onClick={() => void handleCreateOrUpdateSubject()}
                disabled={isSubmitting}
                className="rounded-2xl bg-gradient-to-r from-[#2d63ea] to-[#3da2ff] px-8 py-3 text-base font-semibold text-white shadow-[0_16px_40px_rgba(45,99,234,0.28)] transition hover:translate-y-[-1px] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSubmitting
                  ? "Saving..."
                  : editingSubjectId === null
                    ? "Add Subject"
                    : "Save"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

import { Fragment, useEffect, useMemo, useState } from "react";
import { supabase } from "../../lib/supabaseClient";

type Standard = "10th" | "12th";
type DbStandard = "10" | "12";
type QuestionMode = "interior" | "book-back";
const questionCategoryValues = [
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
  "Answer in Following Detail",
  "Answer in Paragraph",
  "Distinguish Between",
  "Give Reasons",
  "Answer in Briefly"
   
] as const;
type QuestionCategory = "" | (typeof questionCategoryValues)[number];

const standardOptions: Array<{ value: Standard; label: string }> = [
  { value: "10th", label: "10" },
  { value: "12th", label: "12" },
];

const questionModeOptions: Array<{ value: QuestionMode; label: string }> = [
  { value: "interior", label: "interior" },
  { value: "book-back", label: "book-back" },
];

const questionCategoryOptions: Array<{
  value: QuestionCategory;
  label: string;
}> = [
  { value: "", label: "NULL" },
  ...questionCategoryValues.map((category) => ({
    value: category,
    label: category,
  })),
];

type SubjectRow = {
  id: string;
  standard: DbStandard;
  subject_name: string;
};

type ChapterRow = {
  id: string;
  subject_id: string;
  name: string;
};

type QuestionRow = {
  id: string;
  standard: DbStandard;
  subject_id: string;
  chapter_id: string;
  question: string | null;
  question_name?: string | null;
  question_text?: string | null;
  question_title?: string | null;
  title?: string | null;
  name?: string | null;
  mode: string | null;
  category?: string | null;
  questions_sections?: string | null;
  level?: number | null;
  created_at: string | null;
  updated_at: string | null;
  subjects: SubjectRow | null;
  chapters: ChapterRow | null;
};

type QuestionQueryRow = Omit<QuestionRow, "subjects" | "chapters"> & {
  subjects: SubjectRow[] | SubjectRow | null;
  chapters: ChapterRow[] | ChapterRow | null;
};

type QuestionForm = {
  standard: Standard;
  subjectId: string;
  chapterId: string;
  questionName: string;
  mode: QuestionMode;
  category: QuestionCategory;
};

const mapDbStandardToUi = (standard: DbStandard): Standard =>
  standard === "10" ? "10th" : "12th";
const mapUiStandardToDb = (standard: Standard): DbStandard =>
  standard === "10th" ? "10" : "12";

const mapDbCategoryToUi = (
  category: string | null | undefined,
): QuestionCategory => {
  if (
    questionCategoryValues.includes(category as (typeof questionCategoryValues)[number])
  ) {
    return category as QuestionCategory;
  }
  return "";
};

const formatTimestamp = (value: string | null) => {
  if (!value) return "Recently updated";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Recently updated";
  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

const getQuestionText = (question: QuestionRow | null | undefined) => {
  if (!question) return "";

  return (
    question.question ??
    question.question_name ??
    question.question_text ??
    question.question_title ??
    question.title ??
    question.name ??
    ""
  );
};

const getQuestionPreview = (question: QuestionRow | null | undefined) => {
  const normalized = getQuestionText(question).trim();
  return normalized || "Untitled Question";
};

const getInitialForm = (
  subjects: SubjectRow[],
  chapters: ChapterRow[],
  standard: Standard,
): QuestionForm => {
  const matchingSubjects = subjects.filter(
    (subject) => subject.standard === mapUiStandardToDb(standard),
  );
  const selectedSubjectId = matchingSubjects[0]?.id ?? "";
  const matchingChapters = chapters.filter(
    (chapter) => chapter.subject_id === selectedSubjectId,
  );

  return {
    standard,
    subjectId: selectedSubjectId,
    chapterId: matchingChapters[0]?.id ?? "",
    questionName: "",
    mode: "interior",
    category: "",
  };
};

export default function QuestionManager() {
  const [selectedStandard, setSelectedStandard] = useState<Standard>("10th");
  const [selectedSubjectId, setSelectedSubjectId] = useState("");
  const [selectedChapterId, setSelectedChapterId] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(
    null,
  );
  const [formMessage, setFormMessage] = useState("");
  const [subjects, setSubjects] = useState<SubjectRow[]>([]);
  const [chapters, setChapters] = useState<ChapterRow[]>([]);
  const [questions, setQuestions] = useState<QuestionRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [form, setForm] = useState<QuestionForm>(
    getInitialForm([], [], "10th"),
  );

  const visibleSubjects = useMemo(
    () =>
      subjects.filter(
        (subject) => subject.standard === mapUiStandardToDb(selectedStandard),
      ),
    [selectedStandard, subjects],
  );

  const selectedSubject = useMemo(
    () =>
      visibleSubjects.find((subject) => subject.id === selectedSubjectId) ??
      visibleSubjects[0] ??
      null,
    [selectedSubjectId, visibleSubjects],
  );

  const visibleChapters = useMemo(
    () =>
      chapters.filter(
        (chapter) => chapter.subject_id === (selectedSubject?.id ?? ""),
      ),
    [chapters, selectedSubject],
  );

  const selectedChapter = useMemo(
    () =>
      visibleChapters.find((chapter) => chapter.id === selectedChapterId) ??
      null,
    [selectedChapterId, visibleChapters],
  );

  const formSubjects = useMemo(
    () =>
      subjects.filter(
        (subject) => subject.standard === mapUiStandardToDb(form.standard),
      ),
    [form.standard, subjects],
  );

  const formChapters = useMemo(
    () => chapters.filter((chapter) => chapter.subject_id === form.subjectId),
    [chapters, form.subjectId],
  );

  const filteredQuestions = useMemo(() => {
    const normalizedSearch = searchTerm.trim().toLowerCase();

    return questions.filter((question) => {
      if (question.standard !== mapUiStandardToDb(selectedStandard))
        return false;
      if (selectedSubject?.id && question.subject_id !== selectedSubject.id)
        return false;
      if (selectedChapterId && question.chapter_id !== selectedChapterId)
        return false;
      if (!normalizedSearch) return true;

      return (
        getQuestionText(question).toLowerCase().includes(normalizedSearch) ||
        question.id.toLowerCase().includes(normalizedSearch) ||
        (question.mode ?? "").toLowerCase().includes(normalizedSearch) ||
        (question.category ?? "").toLowerCase().includes(normalizedSearch) ||
        (question.chapters?.name ?? "").toLowerCase().includes(normalizedSearch)
      );
    });
  }, [
    questions,
    searchTerm,
    selectedStandard,
    selectedSubject,
    selectedChapterId,
  ]);

  const groupedQuestions = useMemo(() => {
    const groups: Array<{
      chapterId: string;
      chapterName: string;
      questions: QuestionRow[];
    }> = [];

    filteredQuestions.forEach((question) => {
      const existingGroup = groups.find(
        (group) => group.chapterId === question.chapter_id,
      );
      if (existingGroup) {
        existingGroup.questions.push(question);
        return;
      }

      groups.push({
        chapterId: question.chapter_id,
        chapterName: question.chapters?.name ?? "Unknown Chapter",
        questions: [question],
      });
    });

    return groups;
  }, [filteredQuestions]);

  const fetchSubjects = async () => {
    const { data, error } = await supabase
      .from("subjects")
      .select("id, standard, subject_name")
      .order("standard", { ascending: true })
      .order("subject_name", { ascending: true });

    if (error) {
      console.error("Supabase subjects fetch error:", error);
      setFormMessage(error.message || "Unable to load subjects.");
      return [];
    }

    const rows = (data ?? []) as SubjectRow[];
    setSubjects(rows);
    return rows;
  };

  const fetchChapters = async () => {
    const { data, error } = await supabase
      .from("chapters")
      .select("id, subject_id, name")
      .order("name", { ascending: true });

    if (error) {
      console.error("Supabase chapters fetch error:", error);
      setFormMessage(error.message || "Unable to load chapters.");
      return [];
    }

    const rows = (data ?? []) as ChapterRow[];
    setChapters(rows);
    return rows;
  };

  const fetchQuestions = async () => {
    const { data, error } = await supabase
      .from("questions")
      .select(
        "*, subjects(id, standard, subject_name), chapters(id, subject_id, name)",
      )
      .order("created_at", { ascending: true });

    if (error) {
      console.error("Supabase questions fetch error:", error);
      setFormMessage(error.message || "Unable to load questions.");
      return;
    }

    const normalizedRows = ((data ?? []) as QuestionQueryRow[]).map(
      (question) => ({
        ...question,
        subjects: Array.isArray(question.subjects)
          ? (question.subjects[0] ?? null)
          : question.subjects,
        chapters: Array.isArray(question.chapters)
          ? (question.chapters[0] ?? null)
          : question.chapters,
      }),
    );

    setQuestions(normalizedRows);
  };

  const syncSubjectQuestionCount = async (subjectId: string) => {
    if (!subjectId) {
      return true;
    }

    const { count, error: countError } = await supabase
      .from("questions")
      .select("id", { count: "exact", head: true })
      .eq("subject_id", subjectId);

    if (countError) {
      console.error("Supabase questions count error:", countError);
      setFormMessage(
        countError.message || "Question saved, but count was not refreshed.",
      );
      return false;
    }

    const { error: updateError } = await supabase
      .from("subject_meta_data")
      .update({ question_count: count ?? 0 })
      .eq("subject_id", subjectId);

    if (updateError) {
      console.error("Supabase subject_meta_data update error:", updateError);
      setFormMessage(
        updateError.message ||
          "Question saved, but subject question count was not updated.",
      );
      return false;
    }

    return true;
  };

  useEffect(() => {
    const loadData = async () => {
      setIsLoading(true);
      const loadedSubjects = await fetchSubjects();
      const loadedChapters = await fetchChapters();
      await fetchQuestions();

      const firstSubject =
        loadedSubjects.find(
          (subject) => subject.standard === mapUiStandardToDb(selectedStandard),
        ) ?? null;
      const firstChapter =
        loadedChapters.find(
          (chapter) => chapter.subject_id === (firstSubject?.id ?? ""),
        ) ?? null;

      setSelectedSubjectId(firstSubject?.id ?? "");
      setSelectedChapterId(firstChapter?.id ?? "");
      setIsLoading(false);
    };

    void loadData();
  }, []);

  useEffect(() => {
    if (!visibleSubjects.some((subject) => subject.id === selectedSubjectId)) {
      const nextSubjectId = visibleSubjects[0]?.id ?? "";
      setSelectedSubjectId(nextSubjectId);
      setSelectedChapterId(
        chapters.find((chapter) => chapter.subject_id === nextSubjectId)?.id ??
          "",
      );
    }
  }, [chapters, selectedSubjectId, visibleSubjects]);

  useEffect(() => {
    if (selectedChapterId !== "" && !visibleChapters.some((chapter) => chapter.id === selectedChapterId)) {
      setSelectedChapterId(visibleChapters[0]?.id ?? "");
    }
  }, [selectedChapterId, visibleChapters]);

  const openModal = () => {
    setEditingQuestionId(null);
    setForm(getInitialForm(subjects, chapters, selectedStandard));
    setFormMessage("");
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setEditingQuestionId(null);
    setFormMessage("");
    setIsModalOpen(false);
  };

  const handleStandardChange = (standard: Standard) => {
    setSelectedStandard(standard);
    setSearchTerm("");
  };

  const handleFormChange = <K extends keyof QuestionForm>(
    key: K,
    value: QuestionForm[K],
  ) => {
    setFormMessage("");

    if (key === "standard") {
      const nextStandard = value as Standard;
      const nextSubjects = subjects.filter(
        (subject) => subject.standard === mapUiStandardToDb(nextStandard),
      );
      const nextSubjectId = nextSubjects[0]?.id ?? "";
      const nextChapters = chapters.filter(
        (chapter) => chapter.subject_id === nextSubjectId,
      );

      setForm({
        standard: nextStandard,
        subjectId: nextSubjectId,
        chapterId: nextChapters[0]?.id ?? "",
        questionName: form.questionName,
        mode: form.mode,
        category: form.category,
      });
      return;
    }

    if (key === "subjectId") {
      const nextSubjectId = value as string;
      const nextChapters = chapters.filter(
        (chapter) => chapter.subject_id === nextSubjectId,
      );

      setForm((current) => ({
        ...current,
        subjectId: nextSubjectId,
        chapterId: nextChapters[0]?.id ?? "",
      }));
      return;
    }

    setForm((current) => ({ ...current, [key]: value }));
  };

  const handleCreateOrUpdateQuestion = async () => {
    const previousQuestion = editingQuestionId
      ? questions.find((question) => question.id === editingQuestionId)
      : null;
    const trimmedQuestionName = form.questionName.trim();
    const trimmedCategory = form.category.trim();

    if (!form.subjectId || !form.chapterId || !trimmedQuestionName) {
      setFormMessage("Please select subject, chapter, and enter the question.");
      return;
    }

    const isDuplicate = questions.some(
      (question) =>
        question.id !== editingQuestionId &&
        question.subject_id === form.subjectId &&
        question.chapter_id === form.chapterId &&
        getQuestionText(question).toLowerCase() ===
          trimmedQuestionName.toLowerCase(),
    );

    if (isDuplicate) {
      setFormMessage("This question already exists in the selected chapter.");
      return;
    }

    const confirmed = globalThis.confirm(
      editingQuestionId
        ? "Do you want to save these question changes?"
        : "Do you want to add this question?",
    );

    if (!confirmed) {
      return;
    }

    setIsSubmitting(true);
    setFormMessage("");

    const questionPayload = {
      standard: mapUiStandardToDb(form.standard),
      subject_id: form.subjectId,
      chapter_id: form.chapterId,
      question: trimmedQuestionName,
      mode: form.mode,
      category: trimmedCategory || null,
    };

    if (editingQuestionId) {
      const { data, error } = await supabase
        .from("questions")
        .update({
          ...questionPayload,
          updated_at: new Date().toISOString(),
        })
        .select("id, question, mode, category")
        .eq("id", editingQuestionId);

      if (error) {
        console.error("Supabase questions update error:", error);
        setFormMessage(error.message || "Unable to update question.");
        setIsSubmitting(false);
        return;
      }

      const updatedQuestion = data?.[0];
      if (
        !updatedQuestion ||
        !updatedQuestion.question ||
        !updatedQuestion.mode
      ) {
        setFormMessage(
          "Question was sent to Supabase, but the database returned empty values. Please check the questions table triggers or schema.",
        );
        setIsSubmitting(false);
        return;
      }
    } else {
      const { data, error } = await supabase
        .from("questions")
        .insert(questionPayload)
        .select("id, question, mode, category")
        .single();

      if (error) {
        console.error("Supabase questions insert error:", error);
        setFormMessage(error.message || "Unable to add question.");
        setIsSubmitting(false);
        return;
      }

      if (!data.question || !data.mode) {
        setFormMessage(
          "Question was sent to Supabase, but the database saved empty values. Please check the questions table triggers or schema.",
        );
        setIsSubmitting(false);
        return;
      }
    }

    const subjectIdsToSync = new Set<string>([form.subjectId]);
    if (previousQuestion?.subject_id) {
      subjectIdsToSync.add(previousQuestion.subject_id);
    }

    const syncResults = await Promise.all(
      Array.from(subjectIdsToSync).map((subjectId) =>
        syncSubjectQuestionCount(subjectId),
      ),
    );

    await fetchQuestions();
    const selectedFormSubject = subjects.find(
      (subject) => subject.id === form.subjectId,
    );
    if (selectedFormSubject) {
      setSelectedStandard(mapDbStandardToUi(selectedFormSubject.standard));
      setSelectedSubjectId(selectedFormSubject.id);
    }
    setSelectedChapterId(form.chapterId);
    setSearchTerm("");
    setIsSubmitting(false);
    if (syncResults.every(Boolean)) {
      closeModal();
    }
  };

  const handleEditQuestion = (questionId: string) => {
    const question = questions.find((item) => item.id === questionId);

    if (!question || !question.subjects) {
      return;
    }

    const confirmed = globalThis.confirm("Do you want to edit this question?");
    if (!confirmed) {
      return;
    }

    setForm({
      standard: mapDbStandardToUi(question.subjects.standard),
      subjectId: question.subject_id,
      chapterId: question.chapter_id,
      questionName: getQuestionText(question),
      mode:
        question.mode?.toLowerCase() === "bookback" ||
        question.mode?.toLowerCase() === "book-back"
          ? "book-back"
          : "interior",
      category: mapDbCategoryToUi(question.category),
    });
    setEditingQuestionId(question.id);
    setFormMessage("");
    setIsModalOpen(true);
  };

  const handleDeleteQuestion = async (questionId: string) => {
    const confirmed = globalThis.confirm(
      "Do you want to delete this question?",
    );
    if (!confirmed) {
      return;
    }

    const questionToDelete = questions.find((item) => item.id === questionId);
    const { error } = await supabase
      .from("questions")
      .delete()
      .eq("id", questionId);

    if (error) {
      console.error("Supabase questions delete error:", error);
      setFormMessage(error.message || "Unable to delete question.");
      return;
    }

    if (questionToDelete?.subject_id) {
      await syncSubjectQuestionCount(questionToDelete.subject_id);
    }
    await fetchQuestions();
  };

  return (
    <div className="min-h-full">
      <div className="mx-auto w-full space-y-5 rounded-[2rem] bg-white p-5 shadow-[0_24px_80px_rgba(15,23,42,0.08)] md:p-7">
        <section className="rounded-[1.8rem] bg-white p-5 shadow-[0_18px_45px_rgba(59,130,246,0.08)]">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
            <div className="space-y-5">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.35em] text-[#2d63ea]">
                  Standard
                </p>
                <div className="mt-4 flex flex-wrap gap-3">
                  {(["10th", "12th"] as Standard[]).map((standard) => {
                    const isActive = selectedStandard === standard;
                    return (
                      <button
                        key={standard}
                        type="button"
                        onClick={() => handleStandardChange(standard)}
                        className={`rounded-full border px-6 py-3 text-lg font-semibold transition ${
                          isActive
                            ? "border-[#9bc2ff] bg-[#dceaff] text-[#2d63ea] shadow-[0_10px_25px_rgba(45,99,234,0.15)]"
                            : "border-slate-200 bg-white text-slate-500 hover:border-sky-200 hover:text-[#2d63ea]"
                        }`}
                      >
                        {standard}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <p className="text-xs font-bold uppercase tracking-[0.35em] text-[#2d63ea]">
                  Subject
                </p>
                <div className="mt-4 flex flex-wrap gap-3">
                  {visibleSubjects.map((subject) => {
                    const isActive = selectedSubject?.id === subject.id;
                    return (
                      <button
                        key={subject.id}
                        type="button"
                        onClick={() => setSelectedSubjectId(subject.id)}
                        className={`rounded-full border px-5 py-3 text-base font-semibold transition ${
                          isActive
                            ? "border-[#a4c9ff] bg-[#dceaff] text-[#2d63ea]"
                            : "border-slate-200 bg-white text-slate-600 hover:border-sky-200 hover:text-[#2d63ea]"
                        }`}
                      >
                        {subject.subject_name}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label
                  htmlFor="chapter-filter"
                  className="text-xs font-bold uppercase tracking-[0.35em] text-[#2d63ea]"
                >
                  Chapter
                </label>
                <div className="mt-4 max-w-xs">
                  <select
                    id="chapter-filter"
                    value={selectedChapterId}
                    onChange={(event) =>
                      setSelectedChapterId(event.target.value)
                    }
                    className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-base font-medium text-slate-700 outline-none transition focus:border-sky-300"
                  >
                    <option value="">All Chapters</option>
                    {visibleChapters.map((chapter) => (
                      <option key={chapter.id} value={chapter.id}>
                        {chapter.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          </div>
        </section>

        {formMessage && !isModalOpen ? (
          <section className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-600">
            {formMessage}
          </section>
        ) : null}

        <section className="rounded-[1.8rem] bg-white p-5 shadow-[0_18px_45px_rgba(59,130,246,0.08)]">
          <div className="flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#dceaff] text-lg font-bold text-[#2d63ea]">
                {selectedStandard}
              </div>
              <div>
                <h2 className="text-3xl font-bold tracking-tight text-slate-900">
                  {selectedSubject?.subject_name ?? "No Subject Selected"}
                </h2>
                <p className="mt-1 text-base text-slate-500">
                  {selectedChapter ? `${selectedChapter.name} | ` : ""}
                  {filteredQuestions.length} Questions
                </p>
              </div>
            </div>

            <div className="flex w-full flex-col gap-3 xl:w-auto xl:flex-row xl:items-center">
              <label className="relative block w-full xl:w-[22rem]">
                <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400">
                  <svg
                    viewBox="0 0 24 24"
                    className="h-5 w-5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                  >
                    <path
                      d="m21 21-4.35-4.35"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <circle cx="11" cy="11" r="6" />
                  </svg>
                </span>
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(event) => setSearchTerm(event.target.value)}
                  placeholder="Search by chapter or question..."
                  className="w-full rounded-2xl border border-slate-200 bg-white py-3 pl-12 pr-4 text-sm text-slate-700 outline-none transition focus:border-sky-300"
                />
              </label>
              <button
                type="button"
                onClick={openModal}
                disabled={
                  visibleSubjects.length === 0 || visibleChapters.length === 0
                }
                className="self-start rounded-xl bg-gradient-to-r from-[#2d63ea] to-[#3da2ff] px-4 py-3 text-sm font-semibold text-white shadow-[0_12px_28px_rgba(45,99,234,0.24)] transition hover:translate-y-[-1px] disabled:cursor-not-allowed disabled:opacity-60"
              >
                Add Question
              </button>
            </div>
          </div>

          <div className="mt-6 overflow-hidden rounded-[1.6rem] border border-slate-100">
            <div className="overflow-x-auto">
              <table className="min-w-[920px] w-full border-collapse">
                <thead>
                  <tr className="bg-[#f8fbff] text-left text-xs font-bold uppercase tracking-[0.2em] text-slate-400">
                    <th className="px-4 py-4">No.</th>
                    <th className="px-6 py-4">Question</th>
                    <th className="w-[140px] px-4 py-4">Mode</th>
                    <th className="w-[150px] px-4 py-4">Category</th>
                    <th className="w-[180px] px-4 py-4">Updated</th>
                    <th className="w-[110px] px-3 py-4 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {isLoading ? (
                    <tr>
                      <td colSpan={6} className="px-6 py-14 text-center">
                        <p className="text-xl font-semibold text-slate-800">
                          Loading questions...
                        </p>
                        <p className="mt-2 text-sm text-slate-500">
                          Fetching question records from Supabase.
                        </p>
                      </td>
                    </tr>
                  ) : filteredQuestions.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-6 py-14 text-center">
                        <p className="text-xl font-semibold text-slate-800">
                          No questions found.
                        </p>
                        <p className="mt-2 text-sm text-slate-500">
                          Try another filter or add a new question.
                        </p>
                      </td>
                    </tr>
                  ) : (
                    groupedQuestions.map((group) => (
                      <Fragment key={group.chapterId}>
                        <tr className="border-t border-slate-100 bg-[#f8fbff]">
                          <td colSpan={6} className="px-4 py-4">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div className="flex flex-wrap items-center gap-3">
                                <span className="rounded-full bg-[#dceaff] px-3 py-1 text-xs font-bold uppercase tracking-[0.2em] text-[#2d63ea]">
                                  Chapter
                                </span>
                                <span className="text-sm font-semibold text-slate-900">
                                  {group.chapterName}
                                </span>
                              </div>
                              <span className="text-xs font-medium text-slate-400">
                                {group.questions.length} Questions
                              </span>
                            </div>
                          </td>
                        </tr>
                        {group.questions.map((question, index) => (
                          <tr
                            key={question.id}
                            className="border-t border-slate-100 bg-white text-sm text-slate-600"
                          >
                            <td className="px-4 py-4">
                              <span className="inline-flex min-w-10 justify-center rounded-xl bg-[#edf5ff] px-3 py-2 font-bold text-[#2d63ea]">
                                {index + 1}
                              </span>
                            </td>
                            <td className="px-6 py-4">
                              <p className="leading-6 text-slate-700">
                                {getQuestionPreview(question)}
                              </p>
                            </td>
                            <td className="px-4 py-4">
                              <span className="rounded-full bg-[#edf5ff] px-3 py-1 text-xs font-semibold text-[#2d63ea]">
                                {question.mode ?? "interior"}
                              </span>
                            </td>
                            <td className="px-4 py-4">
                              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
                                {question.category ?? "Uncategorized"}
                              </span>
                            </td>
                            <td className="px-4 py-4 font-medium text-slate-500">
                              {formatTimestamp(
                                question.updated_at ?? question.created_at,
                              )}
                            </td>
                            <td className="px-3 py-4">
                              <div className="flex items-center justify-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleEditQuestion(question.id)
                                  }
                                  className="flex h-10 w-10 items-center justify-center rounded-xl border border-sky-200 bg-sky-50 text-sky-600 transition hover:bg-sky-100"
                                  aria-label={`Edit question ${getQuestionPreview(question)}`}
                                >
                                  <svg
                                    viewBox="0 0 24 24"
                                    className="h-4 w-4"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="1.8"
                                  >
                                    <path
                                      d="m4 20 4.5-1 9-9a2.1 2.1 0 0 0-3-3l-9 9L4 20Z"
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                    />
                                  </svg>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleDeleteQuestion(question.id)
                                  }
                                  className="flex h-10 w-10 items-center justify-center rounded-xl border border-rose-200 bg-rose-50 text-rose-500 transition hover:bg-rose-100"
                                  aria-label={`Delete question ${getQuestionPreview(question)}`}
                                >
                                  <svg
                                    viewBox="0 0 24 24"
                                    className="h-4 w-4"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="1.8"
                                  >
                                    <path
                                      d="M5 7h14M9 7V5h6v2m-7 4v6m4-6v6m4-6v6M7 7l1 12h8l1-12"
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                    />
                                  </svg>
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </Fragment>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>

      {isModalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/35 p-4">
          <div className="relative flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-[2rem] bg-white shadow-[0_30px_90px_rgba(15,23,42,0.24)]">
            <button
              type="button"
              onClick={closeModal}
              aria-label="Close add question form"
              className="absolute right-5 top-5 flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-lg font-bold text-slate-500 transition hover:bg-rose-50 hover:text-rose-500"
            >
              x
            </button>

            <div className="overflow-y-auto p-6 sm:p-8">
              <div className="pr-12">
                <p className="text-xs font-bold uppercase tracking-[0.35em] text-[#2d63ea]">
                  {editingQuestionId === null
                    ? "Add Question"
                    : "Edit Question"}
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
                      handleFormChange(
                        "standard",
                        event.target.value as Standard,
                      )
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
                  <select
                    value={form.subjectId}
                    onChange={(event) =>
                      handleFormChange("subjectId", event.target.value)
                    }
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-base text-slate-700 outline-none transition focus:border-sky-300 focus:bg-white"
                  >
                    <option value="">
                      {formSubjects.length > 0
                        ? "Select subject"
                        : "No subjects available"}
                    </option>
                    {formSubjects.map((subject) => (
                      <option key={subject.id} value={subject.id}>
                        {subject.subject_name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="mb-2 block text-sm font-semibold text-slate-700">
                    Chapter
                  </span>
                  <select
                    value={form.chapterId}
                    onChange={(event) =>
                      handleFormChange("chapterId", event.target.value)
                    }
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-base text-slate-700 outline-none transition focus:border-sky-300 focus:bg-white"
                  >
                    <option value="">
                      {formChapters.length > 0
                        ? "Select chapter"
                        : "No chapters available"}
                    </option>
                    {formChapters.map((chapter) => (
                      <option key={chapter.id} value={chapter.id}>
                        {chapter.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="mb-2 block text-sm font-semibold text-slate-700">
                    Mode
                  </span>
                  <select
                    value={form.mode}
                    onChange={(event) =>
                      handleFormChange(
                        "mode",
                        event.target.value as QuestionMode,
                      )
                    }
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-base text-slate-700 outline-none transition focus:border-sky-300 focus:bg-white"
                  >
                    {questionModeOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block md:col-span-2">
                  <span className="mb-2 block text-sm font-semibold text-slate-700">
                    Category
                  </span>
                  <select
                    value={form.category}
                    onChange={(event) =>
                      handleFormChange(
                        "category",
                        event.target.value as QuestionCategory,
                      )
                    }
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-base text-slate-700 outline-none transition focus:border-sky-300 focus:bg-white"
                  >
                    {questionCategoryOptions.map((option) => (
                      <option key={option.value || "null"} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block md:col-span-2">
                  <span className="mb-2 block text-sm font-semibold text-slate-700">
                    Question
                  </span>
                  <textarea
                    value={form.questionName}
                    onChange={(event) =>
                      handleFormChange("questionName", event.target.value)
                    }
                    placeholder="Type the question"
                    rows={5}
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-base text-slate-700 outline-none transition focus:border-sky-300 focus:bg-white"
                  />
                </label>
              </div>
            </div>

            <div className="px-6 py-4 sm:px-8">
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => void handleCreateOrUpdateQuestion()}
                  disabled={isSubmitting}
                  className="rounded-2xl bg-gradient-to-r from-[#2d63ea] to-[#3da2ff] px-8 py-3 text-base font-semibold text-white shadow-[0_16px_40px_rgba(45,99,234,0.28)] transition hover:translate-y-[-1px] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isSubmitting
                    ? "Saving..."
                    : editingQuestionId === null
                      ? "Add Question"
                      : "Save"}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

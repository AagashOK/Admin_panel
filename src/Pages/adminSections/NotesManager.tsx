import { Fragment, useEffect, useMemo, useState } from "react";
import { supabase } from "../../lib/supabaseClient";

type Standard = "10th" | "12th";
type DbStandard = "10" | "12";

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
  created_at: string | null;
  updated_at: string | null;
};

type NoteRow = {
  id: string;
  question_id: string | null;
  answer_type: string | null;
  storage_path: string | null;
  created_at: string | null;
  updated_at: string | null;
};

type NoteForm = {
  standard: Standard;
  subjectId: string;
  chapterId: string;
  questionId: string;
  answerType: string;
  bucketUrl: string;
};

type EnrichedNoteRow = NoteRow & {
  chapter: ChapterRow | null;
  subject: SubjectRow | null;
  question: QuestionRow | null;
};

const standardOptions: Array<{ value: Standard; label: string }> = [
  { value: "10th", label: "10" },
  { value: "12th", label: "12" },
];

const answerTypeOptions = [
  "Eng answer",
  "Eng quick_recall",
  "Tam answer",
  "Tam quick_recall",
];

const mapDbStandardToUi = (standard: DbStandard): Standard =>
  standard === "10" ? "10th" : "12th";
const mapUiStandardToDb = (standard: Standard): DbStandard =>
  standard === "10th" ? "10" : "12";

const getErrorMessage = (error: unknown, fallback: string) => {
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }

  if (error && typeof error === "object") {
    const errorRecord = error as Record<string, unknown>;
    const message =
      typeof errorRecord.message === "string" ? errorRecord.message : "";
    const details =
      typeof errorRecord.details === "string" ? errorRecord.details : "";
    const hint = typeof errorRecord.hint === "string" ? errorRecord.hint : "";
    const code = typeof errorRecord.code === "string" ? errorRecord.code : "";
    const parts = [
      message,
      details,
      hint ? `Hint: ${hint}` : "",
      code ? `Code: ${code}` : "",
    ].filter(Boolean);
    if (parts.length > 0) {
      return parts.join(" ");
    }
  }

  return fallback;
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

const getQuestionLabel = (
  question: QuestionRow | null | undefined,
  limit = 48,
) => {
  const normalized = getQuestionText(question).replace(/\s+/g, " ").trim();
  if (!normalized) return "Untitled Question";
  if (normalized.length <= limit) return normalized;
  return `${normalized.slice(0, limit).trimEnd()}...`;
};

const buildChapterOrderLookup = (chapters: ChapterRow[]) => {
  const lookup = new Map<string, number>();
  const groupedBySubject = new Map<string, ChapterRow[]>();

  chapters.forEach((chapter) => {
    const current = groupedBySubject.get(chapter.subject_id) ?? [];
    current.push(chapter);
    groupedBySubject.set(chapter.subject_id, current);
  });

  groupedBySubject.forEach((subjectChapters) => {
    subjectChapters
      .slice()
      .sort((first, second) => first.name.localeCompare(second.name))
      .forEach((chapter, index) => {
        lookup.set(chapter.id, index + 1);
      });
  });

  return lookup;
};

const getInitialForm = (
  subjects: SubjectRow[],
  chapters: ChapterRow[],
  questions: QuestionRow[],
  standard: Standard,
): NoteForm => {
  const matchingSubjects = subjects.filter(
    (subject) => subject.standard === mapUiStandardToDb(standard),
  );
  const selectedSubjectId = matchingSubjects[0]?.id ?? "";
  const matchingChapters = chapters.filter(
    (chapter) => chapter.subject_id === selectedSubjectId,
  );
  const selectedChapterId = matchingChapters[0]?.id ?? "";
  const matchingQuestions = questions.filter(
    (question) =>
      question.standard === mapUiStandardToDb(standard) &&
      question.subject_id === selectedSubjectId &&
      question.chapter_id === selectedChapterId,
  );

  return {
    standard,
    subjectId: selectedSubjectId,
    chapterId: selectedChapterId,
    questionId: matchingQuestions[0]?.id ?? "",
    answerType: "",
    bucketUrl: "",
  };
};

export default function NotesManager() {
  const [selectedStandard, setSelectedStandard] = useState<Standard>("10th");
  const [selectedSubjectId, setSelectedSubjectId] = useState("");
  const [selectedChapterId, setSelectedChapterId] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [formMessage, setFormMessage] = useState("");
  const [subjects, setSubjects] = useState<SubjectRow[]>([]);
  const [chapters, setChapters] = useState<ChapterRow[]>([]);
  const [questions, setQuestions] = useState<QuestionRow[]>([]);
  const [notes, setNotes] = useState<NoteRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [form, setForm] = useState<NoteForm>(
    getInitialForm([], [], [], "10th"),
  );

  const chapterOrderLookup = useMemo(
    () => buildChapterOrderLookup(chapters),
    [chapters],
  );
  const subjectLookup = useMemo(() => {
    const lookup = new Map<string, SubjectRow>();
    subjects.forEach((subject) => {
      lookup.set(subject.id, subject);
    });
    return lookup;
  }, [subjects]);
  const chapterLookup = useMemo(() => {
    const lookup = new Map<string, ChapterRow>();
    chapters.forEach((chapter) => {
      lookup.set(chapter.id, chapter);
    });
    return lookup;
  }, [chapters]);
  const questionLookup = useMemo(() => {
    const lookup = new Map<string, QuestionRow>();
    questions.forEach((question) => {
      lookup.set(question.id, question);
    });
    return lookup;
  }, [questions]);

  const visibleSubjects = useMemo(
    () =>
      subjects.filter(
        (subject) => subject.standard === mapUiStandardToDb(selectedStandard),
      ),
    [selectedStandard, subjects],
  );

  const selectedSubject = useMemo(
    () =>
      selectedSubjectId
        ? (visibleSubjects.find((subject) => subject.id === selectedSubjectId) ??
          null)
        : null,
    [selectedSubjectId, visibleSubjects],
  );

  const visibleChapters = useMemo(
    () =>
      selectedSubject
        ? chapters.filter(
            (chapter) => chapter.subject_id === selectedSubject.id,
          )
        : chapters.filter((chapter) =>
            visibleSubjects.some((subject) => subject.id === chapter.subject_id),
          ),
    [chapters, selectedSubject, visibleSubjects],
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
  const formQuestions = useMemo(
    () =>
      questions.filter(
        (question) =>
          question.standard === mapUiStandardToDb(form.standard) &&
          question.subject_id === form.subjectId &&
          question.chapter_id === form.chapterId,
      ),
    [form.chapterId, form.standard, form.subjectId, questions],
  );

  const enrichedNotes = useMemo(
    () =>
      notes.map((note) => {
        const question = note.question_id
          ? (questionLookup.get(note.question_id) ?? null)
          : null;
        const chapter = question
          ? (chapterLookup.get(question.chapter_id) ?? null)
          : null;
        const subject = question
          ? (subjectLookup.get(question.subject_id) ?? null)
          : null;

        return {
          ...note,
          chapter,
          subject,
          question,
        };
      }),
    [chapterLookup, notes, questionLookup, subjectLookup],
  );

  const filteredNotes = useMemo(() => {
    const normalizedSearch = searchTerm.trim().toLowerCase();

    return enrichedNotes.filter((note) => {
      const noteSubject = note.subject;
      const noteChapter = note.chapter;

      if (noteSubject && noteSubject.standard !== mapUiStandardToDb(selectedStandard)) {
        return false;
      }
      if (selectedSubject?.id && noteSubject && noteSubject.id !== selectedSubject.id) {
        return false;
      }
      if (selectedChapterId && noteChapter && noteChapter.id !== selectedChapterId) {
        return false;
      }
      if (!normalizedSearch) return true;

      return (
        (note.storage_path ?? "").toLowerCase().includes(normalizedSearch) ||
        getQuestionText(note.question).toLowerCase().includes(normalizedSearch) ||
        (note.question?.id ?? "").toLowerCase().includes(normalizedSearch) ||
        (noteChapter?.name ?? "").toLowerCase().includes(normalizedSearch) ||
        (noteSubject?.subject_name ?? "").toLowerCase().includes(normalizedSearch)
      );
    });
  }, [
    enrichedNotes,
    searchTerm,
    selectedChapterId,
    selectedStandard,
    selectedSubject,
  ]);

  const groupedNotes = useMemo(() => {
    const groups: Array<{
      chapterId: string;
      chapterName: string;
      notes: EnrichedNoteRow[];
    }> = [];

    filteredNotes.forEach((note) => {
      const chapterId = note.chapter?.id ?? "unlinked";
      const chapterName = note.chapter?.name ?? "General Notes";

      const existingGroup = groups.find(
        (group) => group.chapterId === chapterId,
      );
      if (existingGroup) {
        existingGroup.notes.push(note);
        return;
      }

      groups.push({
        chapterId,
        chapterName,
        notes: [note],
      });
    });

    return groups;
  }, [filteredNotes]);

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
    let allQuestions: QuestionRow[] = [];
    let page = 0;
    const pageSize = 1000;
    let hasMore = true;

    while (hasMore) {
      const { data, error } = await supabase
        .from("questions")
        .select("*")
        .range(page * pageSize, (page + 1) * pageSize - 1)
        .order("created_at", { ascending: true });

      if (error) {
        console.error("Supabase questions fetch error:", error);
        setFormMessage(error.message || "Unable to load questions.");
        return [];
      }

      if (data && data.length > 0) {
        allQuestions = [...allQuestions, ...(data as QuestionRow[])];
        if (data.length < pageSize) {
          hasMore = false;
        } else {
          page++;
        }
      } else {
        hasMore = false;
      }
    }

    setQuestions(allQuestions);
    return allQuestions;
  };

  const fetchNotes = async () => {
    let allNotes: NoteRow[] = [];
    let page = 0;
    const pageSize = 1000;
    let hasMore = true;

    while (hasMore) {
      const { data, error } = await supabase
        .from("admin_notes")
        .select("*")
        .range(page * pageSize, (page + 1) * pageSize - 1)
        .order("created_at", { ascending: true });

      if (error) {
        console.error("Supabase admin_notes fetch error:", error);
        setFormMessage(error.message || "Unable to load notes.");
        return [];
      }

      if (data && data.length > 0) {
        allNotes = [...allNotes, ...(data as NoteRow[])];
        if (data.length < pageSize) {
          hasMore = false;
        } else {
          page++;
        }
      } else {
        hasMore = false;
      }
    }

    setNotes(allNotes);
    return allNotes;
  };

  useEffect(() => {
    const loadData = async () => {
      setIsLoading(true);
      const loadedSubjects = await fetchSubjects();
      const loadedChapters = await fetchChapters();
      const loadedQuestions = await fetchQuestions();
      await fetchNotes();

      const savedStandard =
        (globalThis.localStorage?.getItem(
          "admin_notes_standard",
        ) as Standard) || selectedStandard;
      const savedSubjectId =
        globalThis.localStorage?.getItem("admin_notes_subject_id") || "";
      const savedChapterId =
        globalThis.localStorage?.getItem("admin_notes_chapter_id") || "";

      const activeStandard =
        savedStandard === "10th" || savedStandard === "12th"
          ? savedStandard
          : "10th";
      setSelectedStandard(activeStandard);

      const matchingSubjects = loadedSubjects.filter(
        (subject) => subject.standard === mapUiStandardToDb(activeStandard),
      );

      const validSubject = savedSubjectId
        ? (matchingSubjects.find((subject) => subject.id === savedSubjectId) ??
          null)
        : null;
      setSelectedSubjectId(validSubject?.id ?? "");

      if (
        savedChapterId &&
        loadedChapters.some(
          (chapter) =>
            chapter.id === savedChapterId &&
            chapter.subject_id === (validSubject?.id ?? ""),
        )
      ) {
        setSelectedChapterId(savedChapterId);
      } else {
        setSelectedChapterId("");
      }

      setForm(
        getInitialForm(
          loadedSubjects,
          loadedChapters,
          loadedQuestions,
          activeStandard,
        ),
      );
      setIsLoading(false);
    };

    void loadData();
  }, []);

  useEffect(() => {
    try {
      globalThis.localStorage?.setItem(
        "admin_notes_standard",
        selectedStandard,
      );
    } catch {}
  }, [selectedStandard]);

  useEffect(() => {
    try {
      if (selectedSubjectId) {
        globalThis.localStorage?.setItem(
          "admin_notes_subject_id",
          selectedSubjectId,
        );
      }
    } catch {}
  }, [selectedSubjectId]);

  useEffect(() => {
    try {
      globalThis.localStorage?.setItem(
        "admin_notes_chapter_id",
        selectedChapterId,
      );
    } catch {}
  }, [selectedChapterId]);

  useEffect(() => {
    if (
      !isLoading &&
      visibleSubjects.length > 0 &&
      !visibleSubjects.some((subject) => subject.id === selectedSubjectId)
    ) {
      const nextSubjectId = visibleSubjects[0]?.id ?? "";
      setSelectedSubjectId(nextSubjectId);
      setSelectedChapterId("");
    }
  }, [chapters, isLoading, selectedSubjectId, visibleSubjects]);

  useEffect(() => {
    if (
      !isLoading &&
      selectedChapterId !== "" &&
      !visibleChapters.some((chapter) => chapter.id === selectedChapterId)
    ) {
      setSelectedChapterId("");
    }
  }, [isLoading, selectedChapterId, visibleChapters]);

  const openModal = () => {
    setEditingNoteId(null);
    setForm(getInitialForm(subjects, chapters, questions, selectedStandard));
    setFormMessage("");
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setEditingNoteId(null);
    setFormMessage("");
    setIsModalOpen(false);
  };

  const handleStandardChange = (standard: Standard) => {
    setSelectedStandard(standard);
    setSearchTerm("");
  };

  const handleFormChange = <K extends keyof NoteForm>(
    key: K,
    value: NoteForm[K],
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
        questionId:
          questions.find(
            (question) =>
              question.standard === mapUiStandardToDb(nextStandard) &&
              question.subject_id === nextSubjectId &&
              question.chapter_id === (nextChapters[0]?.id ?? ""),
          )?.id ?? "",
        answerType: form.answerType,
        bucketUrl: form.bucketUrl,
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
        questionId:
          questions.find(
            (question) =>
              question.standard === mapUiStandardToDb(current.standard) &&
              question.subject_id === nextSubjectId &&
              question.chapter_id === (nextChapters[0]?.id ?? ""),
          )?.id ?? "",
      }));
      return;
    }

    if (key === "chapterId") {
      const nextChapterId = value as string;

      setForm((current) => ({
        ...current,
        chapterId: nextChapterId,
        questionId:
          questions.find(
            (question) =>
              question.standard === mapUiStandardToDb(current.standard) &&
              question.subject_id === current.subjectId &&
              question.chapter_id === nextChapterId,
          )?.id ?? "",
      }));
      return;
    }

    if (key === "answerType") {
      setForm((current) => ({
        ...current,
        answerType: value as string,
        bucketUrl: value ? current.bucketUrl : "",
      }));
      return;
    }

    setForm((current) => ({ ...current, [key]: value }));
  };

  const handleSaveNote = async () => {
    const trimmedBucketUrl = form.bucketUrl.trim();

    if (
      !form.subjectId ||
      !form.chapterId ||
      !form.questionId ||
      !form.answerType ||
      !trimmedBucketUrl
    ) {
      setFormMessage(
        "Please select subject, chapter, question, answer type, and enter the bucket URL.",
      );
      return;
    }

    const confirmed = globalThis.confirm(
      editingNoteId
        ? "Do you want to save these note changes?"
        : "Do you want to add this note?",
    );

    if (!confirmed) {
      return;
    }

    setIsSubmitting(true);
    setFormMessage("");

    try {
      if (editingNoteId) {
        const { data, error } = await supabase
          .from("admin_notes")
          .update({
            question_id: form.questionId,
            answer_type: form.answerType,
            storage_path: trimmedBucketUrl,
            updated_at: new Date().toISOString(),
          })
          .eq("id", editingNoteId)
          .select("*")
          .single();

        if (error) {
          throw error;
        }

        if (!data) {
          throw new Error("Note update succeeded, but no row was returned.");
        }

        setNotes((current) =>
          current.map((note) =>
            note.id === editingNoteId ? (data as NoteRow) : note,
          ),
        );
      } else {
        const { data, error } = await supabase
          .from("admin_notes")
          .insert({
            question_id: form.questionId,
            answer_type: form.answerType,
            storage_path: trimmedBucketUrl,
          })
          .select("*")
          .single();

        if (error) {
          throw error;
        }

        if (!data) {
          throw new Error("Note insert succeeded, but no row was returned.");
        }

        setNotes((current) => [...current, data as NoteRow]);
      }

      const selectedFormSubject = subjects.find(
        (subject) => subject.id === form.subjectId,
      );
      if (selectedFormSubject) {
        const nextStandard = mapDbStandardToUi(selectedFormSubject.standard);
        setSelectedStandard(nextStandard);
        setSelectedSubjectId(selectedFormSubject.id);
        try {
          globalThis.localStorage?.setItem("admin_notes_standard", nextStandard);
          globalThis.localStorage?.setItem(
            "admin_notes_subject_id",
            selectedFormSubject.id,
          );
          globalThis.localStorage?.setItem(
            "admin_notes_chapter_id",
            form.chapterId,
          );
        } catch {}
      }

      setSelectedChapterId(form.chapterId);
      setSearchTerm("");
      setIsSubmitting(false);
      closeModal();
    } catch (error) {
      const message = getErrorMessage(error, "Unable to save note.");
      console.error("Notes save error:", error);
      setFormMessage(message);
      setIsSubmitting(false);
    }
  };

  const handleEditNote = (noteId: string) => {
    const note = enrichedNotes.find((item) => item.id === noteId);
    const noteSubject = note?.subject;

    if (!note || !note.question || !noteSubject) return;

    const confirmed = globalThis.confirm("Do you want to edit this note?");
    if (!confirmed) {
      return;
    }

    setForm({
      standard: mapDbStandardToUi(noteSubject.standard),
      subjectId: noteSubject.id,
      chapterId: note.question.chapter_id,
      questionId: note.question_id ?? "",
      answerType: note.answer_type ?? "",
      bucketUrl: note.storage_path ?? "",
    });
    setEditingNoteId(note.id);
    setFormMessage("");
    setIsModalOpen(true);
  };

  const handleDeleteNote = async (noteId: string) => {
    const note = enrichedNotes.find((item) => item.id === noteId) ?? null;
    if (!note) return;

    const confirmed = globalThis.confirm("Do you want to delete this note?");
    if (!confirmed) {
      return;
    }

    const { error } = await supabase
      .from("admin_notes")
      .delete()
      .eq("id", noteId);

    if (error) {
      const message = getErrorMessage(error, "Unable to delete note.");
      console.error("Notes delete error:", error);
      setFormMessage(message);
      return;
    }

    setNotes((current) => current.filter((item) => item.id !== noteId));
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
                  <button
                    type="button"
                    onClick={() => setSelectedSubjectId("")}
                    className={`rounded-full border px-5 py-3 text-base font-semibold transition ${
                      selectedSubjectId === ""
                        ? "border-[#a4c9ff] bg-[#dceaff] text-[#2d63ea]"
                        : "border-slate-200 bg-white text-slate-600 hover:border-sky-200 hover:text-[#2d63ea]"
                    }`}
                  >
                    All Subjects
                  </button>
                  {visibleSubjects.map((subject) => {
                    const isActive = selectedSubjectId === subject.id;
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
                  htmlFor="notes-chapter-filter"
                  className="text-xs font-bold uppercase tracking-[0.35em] text-[#2d63ea]"
                >
                  Chapter
                </label>
                <div className="mt-4 max-w-xs">
                  <select
                    id="notes-chapter-filter"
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
                  {selectedSubject?.subject_name ?? "All Subjects"}
                </h2>
                <p className="mt-1 text-base text-slate-500">
                  {selectedChapter ? `${selectedChapter.name} | ` : ""}
                  {filteredNotes.length} Notes
                </p>
              </div>
            </div>

            <div className="flex w-full flex-col gap-3 xl:w-auto xl:flex-row xl:items-center">
              <label className="relative block w-full xl:w-[24rem]">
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
                  placeholder="Search by bucket URL, question, or chapter..."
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
                Add Note
              </button>
            </div>
          </div>

          <div className="mt-6 overflow-hidden rounded-[1.6rem] border border-slate-100">
            <div className="max-h-[70vh] overflow-x-auto overflow-y-auto">
              <table className="min-w-[980px] w-full border-collapse">
                <thead>
                  <tr className="bg-[#f8fbff] text-left text-xs font-bold uppercase tracking-[0.2em] text-slate-400">
                    <th className="sticky top-0 z-20 bg-[#f8fbff] w-[120px] px-4 py-4">
                      Chapter No.
                    </th>
                    <th className="sticky top-0 z-20 bg-[#f8fbff] px-6 py-4">
                      Question
                    </th>
                    <th className="sticky top-0 z-20 bg-[#f8fbff] px-6 py-4">
                      Bucket URL
                    </th>
                    <th className="sticky top-0 z-20 bg-[#f8fbff] w-[140px] px-4 py-4">
                      Updated
                    </th>
                    <th className="sticky top-0 z-20 bg-[#f8fbff] w-[110px] px-3 py-4 text-center">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {isLoading ? (
                    <tr>
                      <td colSpan={5} className="px-6 py-14 text-center">
                        <p className="text-xl font-semibold text-slate-800">
                          Loading notes...
                        </p>
                        <p className="mt-2 text-sm text-slate-500">
                          Preparing note records.
                        </p>
                      </td>
                    </tr>
                  ) : filteredNotes.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-6 py-14 text-center">
                        <p className="text-xl font-semibold text-slate-800">
                          No notes found.
                        </p>
                        <p className="mt-2 text-sm text-slate-500">
                          Add a note from the top button.
                        </p>
                      </td>
                    </tr>
                  ) : (
                    groupedNotes.map((group) => (
                      <Fragment key={group.chapterId}>
                        <tr className="border-t border-slate-100 bg-[#f8fbff]">
                          <td colSpan={5} className="px-4 py-4">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div className="flex flex-wrap items-center gap-3">
                                <span className="rounded-full bg-[#dceaff] px-3 py-1 text-xs font-bold uppercase tracking-[0.2em] text-[#2d63ea]">
                                  Chapter{" "}
                                  {chapterOrderLookup.get(group.chapterId) ??
                                    "-"}
                                </span>
                                <span className="text-sm font-semibold text-slate-900">
                                  {group.chapterName}
                                </span>
                              </div>
                              <span className="text-xs font-medium text-slate-400">
                                {group.notes.length} Notes
                              </span>
                            </div>
                          </td>
                        </tr>
                        {group.notes.map((note) => (
                          <tr
                            key={note.id}
                            className="border-t border-slate-100 bg-white text-sm text-slate-600 align-top"
                          >
                            <td className="px-4 py-4 align-top">
                              <span className="inline-flex min-w-10 justify-center rounded-xl bg-[#edf5ff] px-3 py-2 font-bold text-[#2d63ea]">
                                {chapterOrderLookup.get(
                                  note.chapter?.id ?? "",
                                ) ?? "-"}
                              </span>
                            </td>
                            <td className="min-w-[240px] max-w-[320px] px-6 py-4 align-top">
                              <p className="font-medium text-slate-700">
                                {getQuestionText(note.question).trim() ||
                                  "No Question Selected"}
                              </p>
                            </td>
                            <td className="min-w-[420px] max-w-[600px] px-6 py-4 align-top">
                              <p className="block truncate font-medium text-slate-700">
                                {note.storage_path ?? "-"}
                              </p>
                            </td>
                            <td className="px-4 py-4 align-top font-medium text-slate-500">
                              {formatTimestamp(
                                note.updated_at ?? note.created_at,
                              )}
                            </td>
                            <td className="px-3 py-4 align-top">
                              <div className="flex items-center justify-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleEditNote(note.id)}
                                  className="flex h-10 w-10 items-center justify-center rounded-xl border border-sky-200 bg-sky-50 text-sky-600 transition hover:bg-sky-100"
                                  aria-label={`Edit note ${note.storage_path ?? ""}`}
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
                                  onClick={() => void handleDeleteNote(note.id)}
                                  className="flex h-10 w-10 items-center justify-center rounded-xl border border-rose-200 bg-rose-50 text-rose-500 transition hover:bg-rose-100"
                                  aria-label={`Delete note ${note.storage_path ?? ""}`}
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
              aria-label="Close add note form"
              className="absolute right-5 top-5 flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-lg font-bold text-slate-500 transition hover:bg-rose-50 hover:text-rose-500"
            >
              x
            </button>

            <div className="overflow-y-auto p-6 sm:p-8">
              <div className="pr-12">
                <p className="text-xs font-bold uppercase tracking-[0.35em] text-[#2d63ea]">
                  {editingNoteId === null ? "Add Note" : "Edit Note"}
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
                        {`${chapterOrderLookup.get(chapter.id) ?? "-"} - ${chapter.name}`}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="mb-2 block text-sm font-semibold text-slate-700">
                    Question Name
                  </span>
                  <select
                    value={form.questionId}
                    onChange={(event) =>
                      handleFormChange("questionId", event.target.value)
                    }
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 pr-10 text-base text-slate-700 outline-none transition focus:border-sky-300 focus:bg-white"
                  >
                    <option value="">
                      {formQuestions.length > 0
                        ? "Select question"
                        : "No questions available"}
                    </option>
                    {formQuestions.map((question) => (
                      <option
                        key={question.id}
                        value={question.id}
                        title={getQuestionText(question) || "Untitled Question"}
                      >
                        {getQuestionLabel(question)}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block md:col-span-2">
                  <span className="mb-2 block text-sm font-semibold text-slate-700">
                    Answer Type
                  </span>
                  <div className="flex flex-wrap gap-3">
                    {answerTypeOptions.map((option) => {
                      const isSelected = form.answerType === option;
                      return (
                        <button
                          key={option}
                          type="button"
                          onClick={() => handleFormChange("answerType", option)}
                          className={`rounded-full border px-4 py-2 text-sm font-semibold transition ${
                            isSelected
                              ? "border-[#9bc2ff] bg-[#dceaff] text-[#2d63ea]"
                              : "border-slate-200 bg-white text-slate-600 hover:border-sky-200 hover:text-[#2d63ea]"
                          }`}
                        >
                          {option}
                        </button>
                      );
                    })}
                  </div>
                </label>

                <label className="block md:col-span-2">
                  <span className="mb-2 block text-sm font-semibold text-slate-700">
                    Bucket URL
                  </span>
                  <input
                    type="url"
                    value={form.bucketUrl}
                    onChange={(event) =>
                      handleFormChange("bucketUrl", event.target.value)
                    }
                    placeholder={
                      form.answerType
                        ? "Enter bucket URL"
                        : "Select answer type first"
                    }
                    disabled={!form.answerType}
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-base text-slate-700 outline-none transition focus:border-sky-300 focus:bg-white disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400"
                  />
                </label>
              </div>
            </div>

            <div className="px-6 py-4 sm:px-8">
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => void handleSaveNote()}
                  disabled={isSubmitting}
                  className="rounded-2xl bg-gradient-to-r from-[#2d63ea] to-[#3da2ff] px-8 py-3 text-base font-semibold text-white shadow-[0_16px_40px_rgba(45,99,234,0.28)] transition hover:translate-y-[-1px] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isSubmitting
                    ? "Saving..."
                    : editingNoteId === null
                      ? "Add Note"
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

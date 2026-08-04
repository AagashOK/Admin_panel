import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../lib/supabaseClient";

type BoxDraft = {
  quizTitle: string;
  subjectName: string;
  chapterName: string;
  standard: string;
  mode: string;
};

type QuestionDraft = {
  questionTitle: string;
  options: string[];
  correctAnswerIndex: number;
  mode: string;
};

type QuizQuestion = QuestionDraft & {
  id: string; // UUID from Supabase
  selectedAnswerIndex: number | null;
  checkedAnswerIndex: number | null;
};

type QuizBox = BoxDraft & {
  id: string; // UUID from Supabase
  chapterId: string | null;
  questions: QuizQuestion[];
};

const standardOptions = ["10", "12"];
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

const getTextValue = (value: unknown): string => {
  if (typeof value !== "string") return "";
  return value.trim();
};

const getChapterNameFromRow = (row: Record<string, unknown>): string => {
  return (
    getTextValue(row.chapter_name) ||
    getTextValue(row.chapterName) ||
    getTextValue(row.chapter) ||
    getTextValue(row.name) ||
    getTextValue(row.chapter_title) ||
    getTextValue(row.title)
  );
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

const getQuizTitleFromRow = (row: Record<string, unknown>): string => {
  return (
    getTextValue(row.title) ||
    getTextValue(row.quiz_title) ||
    getTextValue(row.quizTitle) ||
    getTextValue(row.name)
  );
};

const getQuestionTitleFromRow = (row: Record<string, unknown>): string => {
  return (
    getTextValue(row.question_title) ||
    getTextValue(row.question) ||
    getTextValue(row.title) ||
    getTextValue(row.name)
  );
};

const getQuizIdFromQuestionRow = (row: Record<string, unknown>): string => {
  return getTextValue(row.quiz_id) || getTextValue(row.quizzes_id);
};

const getOptionsFromQuestionRow = (row: Record<string, unknown>): string[] => {
  if (Array.isArray(row.options)) {
    const options = row.options.map((item: unknown) => String(item));
    if (options.length === 4) return options;
  }

  const options = [
    getTextValue(row.option_a),
    getTextValue(row.option_b),
    getTextValue(row.option_c),
    getTextValue(row.option_d),
  ];

  return options.some(Boolean) ? options : ["", "", "", ""];
};

const getCorrectAnswerIndexFromRow = (
  row: Record<string, unknown>,
  options: string[]
): number => {
  if (typeof row.correct_answer_index === "number") {
    return row.correct_answer_index >= 0 && row.correct_answer_index < 4
      ? row.correct_answer_index
      : 0;
  }

  const rawValue = (
    getTextValue(row.correct_answer) ||
    getTextValue(row.correct_option) ||
    getTextValue(row.answer)
  ).toLowerCase();
  if (!rawValue) return 0;

  const optionLetterMap: Record<string, number> = {
    a: 0,
    "option a": 0,
    b: 1,
    "option b": 1,
    c: 2,
    "option c": 2,
    d: 3,
    "option d": 3,
  };

  if (rawValue in optionLetterMap) {
    return optionLetterMap[rawValue];
  }

  const matchedIndex = options.findIndex(
    (option) => option.trim().toLowerCase() === rawValue
  );

  return matchedIndex >= 0 ? matchedIndex : 0;
};

const newBoxDraft = (): BoxDraft => ({
  quizTitle: "",
  subjectName: "",
  chapterName: "",
  standard: "",
  mode: "book-back",
});

const newQuestionDraft = (): QuestionDraft => ({
  questionTitle: "",
  options: ["", "", "", ""],
  correctAnswerIndex: 0,
  mode: "book-back",
});

const cardTone = (active: boolean) =>
  active
    ? "border-sky-300 bg-sky-50 shadow-[0_18px_40px_rgba(28,103,246,0.12)]"
    : "border-slate-200 bg-slate-50 hover:border-sky-200 hover:bg-white hover:shadow-[0_14px_32px_rgba(15,23,42,0.08)]";

export default function AddQuiz() {
  const [boxDraft, setBoxDraft] = useState<BoxDraft>(newBoxDraft);
  const [questionDraft, setQuestionDraft] = useState<QuestionDraft>(newQuestionDraft);
  const [quizBoxes, setQuizBoxes] = useState<QuizBox[]>([]);
  const [selectedQuizId, setSelectedQuizId] = useState<string | null>(null);
  const [subjectFilter, setSubjectFilter] = useState("All Subjects");
  const [editingQuizId, setEditingQuizId] = useState<string | null>(null);
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);
  const [deletingQuizId, setDeletingQuizId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false); // ← loading state
  const [subjectRecords, setSubjectRecords] = useState<SubjectRecord[]>([]);
  const [chapterRecords, setChapterRecords] = useState<ChapterRecord[]>([]);
  const [chapterMenuOpen, setChapterMenuOpen] = useState(false);
  const chapterMenuRef = useRef<HTMLDivElement | null>(null);

  const loadAllQuizData = useCallback(async () => {
    const [subjectsRes, chaptersRes, quizzesRes, questionsRes] = await Promise.all([
      supabase.from("subjects").select("*"),
      supabase.from("chapters").select("*"),
      supabase.from("quizzes").select("*"),
      supabase.from("quiz_questions").select("*"),
    ]);

    if (subjectsRes.error) {
      console.error("Fetch subjects error:", subjectsRes.error.message);
      return;
    }
    if (chaptersRes.error) {
      console.error("Fetch chapters error:", chaptersRes.error.message);
      return;
    }
    if (quizzesRes.error) {
      console.error("Fetch quizzes error:", quizzesRes.error.message);
      return;
    }
    if (questionsRes.error) {
      console.error("Fetch quiz questions error:", questionsRes.error.message);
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

    const questionsByQuizId = new Map<string, QuizQuestion[]>();
    for (const row of questionsRes.data ?? []) {
      const quizId = getQuizIdFromQuestionRow(row);
      const questionId = typeof row.id === "string" ? row.id : "";
      if (!quizId || !questionId) continue;

      const options = getOptionsFromQuestionRow(row);
      const questionMode =
        typeof row.mode === "string" && row.mode.trim()
          ? row.mode.trim()
          : "book-back";

      const question: QuizQuestion = {
        id: questionId,
        questionTitle: getQuestionTitleFromRow(row),
        options,
        correctAnswerIndex: getCorrectAnswerIndexFromRow(row, options),
        mode: questionMode,
        selectedAnswerIndex: null,
        checkedAnswerIndex: null,
      };

      if (!questionsByQuizId.has(quizId)) {
        questionsByQuizId.set(quizId, []);
      }
      questionsByQuizId.get(quizId)?.push(question);
    }

    const mappedQuizzes: QuizBox[] = (quizzesRes.data ?? [])
      .map((row) => {
        const id = typeof row.id === "string" ? row.id : "";
        if (!id) return null;

        const subjectId =
          typeof row.subject_id === "string" ? row.subject_id : null;
        const chapterId =
          typeof row.chapter_id === "string"
            ? row.chapter_id
            : typeof row.chapter === "string"
            ? row.chapter
            : null;

        const subjectMatch = mappedSubjects.find((item) => item.id === subjectId);
        const chapterMatch = mappedChapters.find((item) => item.id === chapterId);

        const subjectName =
          subjectMatch?.subjectName || getSubjectNameFromRow(row) || "";
        const standard = subjectMatch?.standard || "";
        const chapterName =
          chapterMatch?.chapterName || getChapterNameFromRow(row) || "";
        const mode =
          typeof row.mode === "string" && row.mode.trim()
            ? row.mode.trim()
            : "book-back";

        return {
          id,
          quizTitle: getQuizTitleFromRow(row),
          subjectName,
          chapterName,
          standard,
          mode,
          chapterId,
          questions: questionsByQuizId.get(id) ?? [],
        };
      })
      .filter((quiz): quiz is QuizBox => quiz !== null);

    setSubjectRecords(mappedSubjects);
    setChapterRecords(mappedChapters);
    setQuizBoxes(mappedQuizzes);
    setSelectedQuizId((current) =>
      current && mappedQuizzes.some((quiz) => quiz.id === current) ? current : null
    );
    setEditingQuizId((current) =>
      current && mappedQuizzes.some((quiz) => quiz.id === current) ? current : null
    );
  }, []);

  const selectedSubjectRecord =
    subjectRecords.find(
      (subject) =>
        subject.subjectName.toLowerCase() === boxDraft.subjectName.trim().toLowerCase() &&
        (!subject.standard || subject.standard === boxDraft.standard)
    ) ??
    subjectRecords.find(
      (subject) =>
        subject.subjectName.toLowerCase() === boxDraft.subjectName.trim().toLowerCase()
    ) ??
    null;

  const isSubjectSelected = Boolean(boxDraft.subjectName.trim());

  const subjectOptions = useMemo(() => {
    const dbSubjects = boxDraft.standard
      ? subjectRecords.filter(
          (sub) => !sub.standard || sub.standard === boxDraft.standard
        )
      : subjectRecords;
    const names = Array.from(
      new Set(dbSubjects.map((s) => s.subjectName).filter(Boolean))
    );
    return names.sort((a, b) => a.localeCompare(b));
  }, [subjectRecords, boxDraft.standard]);

  const filteredChapterRecords = useMemo(() => {
    if (!boxDraft.subjectName.trim()) return [];
    const targetSubjectName = boxDraft.subjectName.trim().toLowerCase();

    const matchedSubject =
      subjectRecords.find(
        (s) =>
          s.subjectName.toLowerCase() === targetSubjectName &&
          (!s.standard || !boxDraft.standard || s.standard === boxDraft.standard)
      ) ??
      subjectRecords.find(
        (s) => s.subjectName.toLowerCase() === targetSubjectName
      );

    const subjectChapters = chapterRecords.filter((chapter) => {
      if (matchedSubject && chapter.subjectId) {
        return chapter.subjectId === matchedSubject.id;
      }
      if (chapter.subjectName) {
        return chapter.subjectName.toLowerCase() === targetSubjectName;
      }
      return true;
    });

    const standardMatched = subjectChapters.filter(
      (chapter) =>
        !chapter.standard || !boxDraft.standard || chapter.standard === boxDraft.standard
    );

    return standardMatched.length > 0 ? standardMatched : subjectChapters;
  }, [chapterRecords, subjectRecords, boxDraft.subjectName, boxDraft.standard]);

  const selectedChapterRecord =
    filteredChapterRecords.find(
      (chapter) =>
        chapter.chapterName.toLowerCase() ===
        boxDraft.chapterName.trim().toLowerCase()
    ) ?? null;

  const visibleChapterRecords = useMemo(() => {
    const chapterInput = boxDraft.chapterName.trim().toLowerCase();
    if (!chapterInput) return filteredChapterRecords;

    return filteredChapterRecords.filter((chapter) =>
      chapter.chapterName.toLowerCase().includes(chapterInput)
    );
  }, [boxDraft.chapterName, filteredChapterRecords]);

  const subjectFilterOptions = useMemo(
    () =>
      Array.from(new Set(subjectRecords.map((subject) => subject.subjectName))).sort(
        (a, b) => a.localeCompare(b)
      ),
    [subjectRecords]
  );

  const selectedQuiz = quizBoxes.find((quiz) => quiz.id === selectedQuizId) ?? null;
  const filteredBoxes =
    subjectFilter === "All Subjects"
      ? quizBoxes
      : quizBoxes.filter((quiz) => quiz.subjectName === subjectFilter);

  const canSaveBox =
    boxDraft.quizTitle.trim() &&
    boxDraft.subjectName.trim() &&
    boxDraft.chapterName.trim() &&
    boxDraft.standard.trim();

  const canSaveQuestion =
    questionDraft.questionTitle.trim() &&
    questionDraft.options.every((option) => option.trim());

  useEffect(() => {
    loadAllQuizData();
  }, [loadAllQuizData]);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        chapterMenuRef.current &&
        !chapterMenuRef.current.contains(event.target as Node)
      ) {
        setChapterMenuOpen(false);
      }
    };

    document.addEventListener("mousedown", handleOutsideClick);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
    };
  }, []);

  useEffect(() => {
    const refresh = () => {
      loadAllQuizData();
    };

    const syncChannel = supabase
      .channel("admin-quiz-sync")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "quizzes" },
        refresh
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "quiz_questions" },
        refresh
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "subjects" },
        refresh
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "chapters" },
        refresh
      )
      .subscribe();

    const intervalId = window.setInterval(refresh, 10000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
      supabase.removeChannel(syncChannel);
    };
  }, [loadAllQuizData]);

  const resetBoxDraft = () => {
    setBoxDraft(newBoxDraft());
    setEditingQuizId(null);
    setChapterMenuOpen(false);
  };

  const resetQuestionDraft = () => {
    setQuestionDraft(newQuestionDraft());
    setEditingQuestionId(null);
  };

  const updateQuestionOption = (index: number, value: string) => {
    setQuestionDraft((current) => ({
      ...current,
      options: current.options.map((option, optionIndex) =>
        optionIndex === index ? value : option
      ),
    }));
  };

  // ─── SAVE BOX (INSERT or UPDATE to Supabase) ────────────────────────────────
  const saveBox = async () => {
    if (!canSaveBox) return;
    if (!boxDraft.subjectName.trim()) {
      alert("Please select a subject.");
      return;
    }
    if (!boxDraft.standard.trim()) {
      alert("Please select a standard.");
      return;
    }
    const chapterInput = boxDraft.chapterName.trim();
    if (!chapterInput) {
      alert("Please enter chapter name.");
      return;
    }

    setLoading(true);
    let subjectId =
      subjectRecords.find(
        (subject) =>
          subject.subjectName.toLowerCase() === boxDraft.subjectName.trim().toLowerCase() &&
          subject.standard === boxDraft.standard
      )?.id ??
      selectedSubjectRecord?.id ??
      null;

    if (!subjectId) {
      const { data: createdSubject, error: createSubjectError } = await supabase
        .from("subjects")
        .insert([
          {
            subject_name: boxDraft.subjectName.trim(),
            standard: boxDraft.standard,
          },
        ])
        .select()
        .single();

      if (createSubjectError || !createdSubject?.id) {
        console.error("Create subject error:", createSubjectError?.message);
        alert(
          "❌ Failed to set subject in subjects table: " +
            (createSubjectError?.message ?? "Unknown error")
        );
        setLoading(false);
        return;
      }

      subjectId = createdSubject.id;
      setSubjectRecords((current) => [
        ...current,
        {
          id: createdSubject.id,
          subjectName:
            typeof createdSubject.subject_name === "string"
              ? createdSubject.subject_name
              : boxDraft.subjectName.trim(),
          standard:
            createdSubject.standard !== null &&
            createdSubject.standard !== undefined
              ? String(createdSubject.standard)
              : boxDraft.standard,
        },
      ]);
    }

    let chapterId = selectedChapterRecord?.id ?? null;

    if (!chapterId) {
      const chapterPayloads: Record<string, unknown>[] = [
        {
          chapter_name: chapterInput,
          subject_id: subjectId,
        },
        {
          chapter: chapterInput,
          subject_id: subjectId,
        },
        {
          name: chapterInput,
          subject_id: subjectId,
        },
        {
          chapter_title: chapterInput,
          subject_id: subjectId,
        },
        {
          chapter_name: chapterInput,
          subject_name: boxDraft.subjectName.trim(),
        },
        {
          chapter: chapterInput,
          subject_name: boxDraft.subjectName.trim(),
        },
        {
          name: chapterInput,
          subject_name: boxDraft.subjectName.trim(),
        },
      ];

      let createdChapter: Record<string, unknown> | null = null;
      let createChapterError: { message?: string } | null = null;

      for (const payload of chapterPayloads) {
        const result = await supabase
          .from("chapters")
          .insert([payload])
          .select()
          .single();

        if (!result.error && result.data?.id) {
          createdChapter = result.data as Record<string, unknown>;
          createChapterError = null;
          break;
        }

        createChapterError = result.error ?? createChapterError;
      }

      if (createChapterError || !createdChapter?.id) {
        console.error("Create chapter error:", createChapterError?.message);
        alert("❌ Failed to create chapter: " + (createChapterError?.message ?? "Unknown error"));
        setLoading(false);
        return;
      }

      chapterId = String(createdChapter.id);
      setChapterRecords((current) => [
        ...current,
        {
          id: String(createdChapter.id),
          chapterName: getChapterNameFromRow(createdChapter) || chapterInput,
          subjectId:
            typeof createdChapter.subject_id === "string"
              ? createdChapter.subject_id
              : subjectId,
          subjectName:
            typeof createdChapter.subject_name === "string"
              ? createdChapter.subject_name
              : boxDraft.subjectName.trim(),
          standard:
            createdChapter.standard !== null && createdChapter.standard !== undefined
              ? String(createdChapter.standard)
              : boxDraft.standard,
        },
      ]);
    }

    if (editingQuizId !== null) {
      // UPDATE existing quiz in Supabase
      const updatePayloads: Record<string, unknown>[] = [
        {
          title: boxDraft.quizTitle,
          subject_id: subjectId,
          chapter_id: chapterId,
          mode: boxDraft.mode,
        },
        {
          title: boxDraft.quizTitle,
          subject_id: subjectId,
          chapter_id: chapterId,
        },
        {
          title: boxDraft.quizTitle,
          subject_id: subjectId,
          mode: boxDraft.mode,
        },
        {
          quiz_title: boxDraft.quizTitle,
          subject_id: subjectId,
          chapter_id: chapterId,
          mode: boxDraft.mode,
        },
      ];

      let updateError: { message?: string } | null = null;
      let updated = false;
      const errors: string[] = [];
      for (const [idx, payload] of updatePayloads.entries()) {
        const { error } = await supabase
          .from("quizzes")
          .update(payload)
          .eq("id", editingQuizId);

        if (!error) {
          updated = true;
          updateError = null;
          break;
        }
        errors.push(`Payload ${idx + 1} (${Object.keys(payload).join(", ")}): ${error.message}`);
        updateError = error;
      }

      if (!updated) {
        console.error("Update quiz error:", updateError?.message);
        alert("❌ Failed to update quiz.\n\nErrors:\n" + errors.join("\n"));
        setLoading(false);
        return;
      }

      // Update local state
      setQuizBoxes((current) =>
        current.map((quiz) =>
          quiz.id === editingQuizId ? { ...quiz, ...boxDraft } : quiz
        )
      );
    } else {
      // INSERT new quiz into Supabase (exact schema: title, subject_id, chapter_id, mode, total_questions)
      const insertPayloads: Record<string, unknown>[] = [
        {
          title: boxDraft.quizTitle,
          subject_id: subjectId,
          chapter_id: chapterId,
          mode: boxDraft.mode,
          total_questions: 0,
        },
        {
          title: boxDraft.quizTitle,
          subject_id: subjectId,
          chapter_id: chapterId,
          mode: boxDraft.mode,
        },
        {
          title: boxDraft.quizTitle,
          subject_id: subjectId,
          chapter_id: chapterId,
        },
        {
          quiz_title: boxDraft.quizTitle,
          subject_id: subjectId,
          chapter_id: chapterId,
          mode: boxDraft.mode,
        },
      ];

      let data: Record<string, unknown> | null = null;
      let insertError: { message?: string } | null = null;
      const errors: string[] = [];
      for (const [idx, payload] of insertPayloads.entries()) {
        const result = await supabase
          .from("quizzes")
          .insert([payload])
          .select()
          .single();

        if (!result.error && result.data) {
          data = result.data as Record<string, unknown>;
          insertError = null;
          break;
        }
        errors.push(`Payload ${idx + 1} (${Object.keys(payload).join(", ")}): ${result.error?.message}`);
        insertError = result.error ?? insertError;
      }

      if (!data) {
        console.error("Insert quiz error:", insertError?.message);
        alert("❌ Failed to save quiz.\n\nErrors:\n" + errors.join("\n"));
        setLoading(false);
        return;
      }

      // Add to local state using Supabase returned UUID
      setQuizBoxes((current) => [
        ...current,
        {
          id: String(data.id), // ← real UUID from Supabase
          ...boxDraft,
          chapterId,
          questions: [],
        },
      ]);
    }

    await loadAllQuizData();
    setLoading(false);
    resetBoxDraft();
  };

  const editBox = (quizId: string) => {
    const quiz = quizBoxes.find((item) => item.id === quizId);
    if (!quiz) return;
    setBoxDraft({
      quizTitle: quiz.quizTitle,
      subjectName: quiz.subjectName,
      chapterName: quiz.chapterName,
      standard: quiz.standard,
      mode: quiz.mode || "book-back",
    });
    setEditingQuizId(quizId);
    setSelectedQuizId(null);
    setChapterMenuOpen(false);
  };

  // ─── DELETE BOX (DELETE from Supabase) ──────────────────────────────────────
  const deleteBox = async (quizId: string) => {
    setDeletingQuizId(quizId);
    try {
      // 1. Delete associated questions from quiz_questions table first
      for (const column of ["quizzes_id", "quiz_id"]) {
        const { error } = await supabase
          .from("quiz_questions")
          .delete()
          .eq(column, quizId);
        if (!error) break;
      }

      // 2. Delete the quiz row from quizzes table
      const { error: deleteQuizError } = await supabase
        .from("quizzes")
        .delete()
        .eq("id", quizId);

      if (deleteQuizError) {
        console.error("Delete quiz error:", deleteQuizError.message);
        alert("❌ Failed to delete quiz: " + deleteQuizError.message);
        return;
      }

      await loadAllQuizData();
      if (selectedQuizId === quizId) setSelectedQuizId(null);
      if (editingQuizId === quizId) resetBoxDraft();
    } catch (err: any) {
      console.error("Unexpected delete error:", err);
      alert("❌ Delete error: " + (err?.message ?? String(err)));
    } finally {
      setDeletingQuizId(null);
    }
  };

  // ─── SAVE QUESTION (INSERT or UPDATE to Supabase) ───────────────────────────
  const saveQuestion = async () => {
    if (!selectedQuiz || !canSaveQuestion) return;
    setLoading(true);

    if (editingQuestionId !== null) {
      // UPDATE existing question in Supabase with schema-safe fallbacks
      const updatePayloads: Record<string, unknown>[] = [
        {
          quizzes_id: selectedQuiz.id,
          question: questionDraft.questionTitle,
          option_a: questionDraft.options[0],
          option_b: questionDraft.options[1],
          option_c: questionDraft.options[2],
          option_d: questionDraft.options[3],
          correct_option: String.fromCharCode(65 + questionDraft.correctAnswerIndex),
        },
        {
          quiz_id: selectedQuiz.id,
          chapter_id: selectedQuiz.chapterId ?? null,
          question_title: questionDraft.questionTitle,
          options: questionDraft.options,
          correct_answer_index: questionDraft.correctAnswerIndex,
        },
        {
          quizzes_id: selectedQuiz.id,
          chapter_id: selectedQuiz.chapterId ?? null,
          question: questionDraft.questionTitle,
          option_a: questionDraft.options[0],
          option_b: questionDraft.options[1],
          option_c: questionDraft.options[2],
          option_d: questionDraft.options[3],
          correct_option: String.fromCharCode(65 + questionDraft.correctAnswerIndex),
        },
        {
          quizzes_id: selectedQuiz.id,
          chapter_id: selectedQuiz.chapterId ?? null,
          question: questionDraft.questionTitle,
          option_a: questionDraft.options[0],
          option_b: questionDraft.options[1],
          option_c: questionDraft.options[2],
          option_d: questionDraft.options[3],
          answer: questionDraft.options[questionDraft.correctAnswerIndex] ?? "",
        },
      ];

      let updateError: { message?: string } | null = null;
      let updated = false;
      const errors: string[] = [];

      for (const [idx, payload] of updatePayloads.entries()) {
        const { error } = await supabase
          .from("quiz_questions")
          .update(payload)
          .eq("id", editingQuestionId);

        if (!error) {
          updated = true;
          updateError = null;
          break;
        }

        errors.push(`Payload ${idx + 1} failed: ${error.message}`);
        updateError = error;
      }

      if (!updated) {
        console.error("Update question error:", updateError?.message);
        const { data: sampleData } = await supabase.from("quiz_questions").select("*").limit(1);
        const columns = sampleData && sampleData.length > 0 ? Object.keys(sampleData[0]).join(", ") : "unknown";
        alert("❌ Failed to update question.\n\nErrors:\n" + errors.join("\n") + "\n\nActual database columns in 'quiz_questions': " + columns);
        setLoading(false);
        return;
      }



      // Update local state
      setQuizBoxes((current) =>
        current.map((quiz) => {
          if (quiz.id !== selectedQuiz.id) return quiz;
          return {
            ...quiz,
            mode: questionDraft.mode,
            questions: quiz.questions.map((question) =>
              question.id === editingQuestionId
                ? {
                    ...question,
                    questionTitle: questionDraft.questionTitle,
                    options: questionDraft.options,
                    correctAnswerIndex: questionDraft.correctAnswerIndex,
                    mode: questionDraft.mode,
                    selectedAnswerIndex: null,
                    checkedAnswerIndex: null,
                  }
                : question
            ),
          };
        })
      );
    } else {
      // INSERT new question into Supabase with schema-safe fallbacks
      const insertPayloads: Record<string, unknown>[] = [
        {
          quizzes_id: selectedQuiz.id,
          question: questionDraft.questionTitle,
          option_a: questionDraft.options[0],
          option_b: questionDraft.options[1],
          option_c: questionDraft.options[2],
          option_d: questionDraft.options[3],
          correct_option: String.fromCharCode(65 + questionDraft.correctAnswerIndex),
        },
        {
          quiz_id: selectedQuiz.id,
          chapter_id: selectedQuiz.chapterId ?? null,
          question_title: questionDraft.questionTitle,
          options: questionDraft.options,
          correct_answer_index: questionDraft.correctAnswerIndex,
        },
        {
          quizzes_id: selectedQuiz.id,
          chapter_id: selectedQuiz.chapterId ?? null,
          question: questionDraft.questionTitle,
          option_a: questionDraft.options[0],
          option_b: questionDraft.options[1],
          option_c: questionDraft.options[2],
          option_d: questionDraft.options[3],
          correct_option: String.fromCharCode(65 + questionDraft.correctAnswerIndex),
        },
        {
          quizzes_id: selectedQuiz.id,
          chapter_id: selectedQuiz.chapterId ?? null,
          question: questionDraft.questionTitle,
          option_a: questionDraft.options[0],
          option_b: questionDraft.options[1],
          option_c: questionDraft.options[2],
          option_d: questionDraft.options[3],
          answer: questionDraft.options[questionDraft.correctAnswerIndex] ?? "",
        },
      ];

      let data: Record<string, unknown> | null = null;
      let insertError: { message?: string } | null = null;
      const errors: string[] = [];

      for (const [idx, payload] of insertPayloads.entries()) {
        const result = await supabase
          .from("quiz_questions")
          .insert([payload])
          .select()
          .single();

        if (!result.error && result.data) {
          data = result.data as Record<string, unknown>;
          insertError = null;
          break;
        }

        errors.push(`Payload ${idx + 1} failed: ${result.error?.message}`);
        insertError = result.error ?? insertError;
      }

      if (!data) {
        console.error("Insert question error:", insertError?.message);
        const { data: sampleData } = await supabase.from("quiz_questions").select("*").limit(1);
        const columns = sampleData && sampleData.length > 0 ? Object.keys(sampleData[0]).join(", ") : "unknown";
        alert("❌ Failed to save question.\n\nErrors:\n" + errors.join("\n") + "\n\nActual database columns in 'quiz_questions': " + columns);
        setLoading(false);
        return;
      }

      // Try updating total_questions count and mode in quizzes table
      try {
        await supabase
          .from("quizzes")
          .update({
            total_questions: selectedQuiz.questions.length + 1,
          })
          .eq("id", selectedQuiz.id);
      } catch (e) {
        console.warn("Could not update total_questions/mode on quizzes table:", e);
      }

      // Add to local state using Supabase returned UUID
      setQuizBoxes((current) =>
        current.map((quiz) => {
          if (quiz.id !== selectedQuiz.id) return quiz;
          return {
            ...quiz,
            mode: questionDraft.mode,
            questions: [
              ...quiz.questions,
              {
                id: String(data.id), // ← real UUID from Supabase
                questionTitle: questionDraft.questionTitle,
                options: questionDraft.options,
                correctAnswerIndex: questionDraft.correctAnswerIndex,
                mode: questionDraft.mode,
                selectedAnswerIndex: null,
                checkedAnswerIndex: null,
              },
            ],
          };
        })
      );
    }

    await loadAllQuizData();
    setLoading(false);
    resetQuestionDraft();
  };

  const editQuestion = (questionId: string) => {
    if (!selectedQuiz) return;
    const question = selectedQuiz.questions.find((item) => item.id === questionId);
    if (!question) return;
    setQuestionDraft({
      questionTitle: question.questionTitle,
      options: [...question.options],
      correctAnswerIndex: question.correctAnswerIndex,
      mode: question.mode || "book-back",
    });
    setEditingQuestionId(questionId);
  };

  // ─── DELETE QUESTION (DELETE from Supabase) ─────────────────────────────────
  const deleteQuestion = async (questionId: string) => {
    const deleteFilters = [
      { column: "id", value: questionId },
    ];

    let deleteError: { message?: string } | null = null;
    let deleted = false;

    for (const filter of deleteFilters) {
      const { error } = await supabase
        .from("quiz_questions")
        .delete()
        .eq(filter.column, filter.value);

      if (!error) {
        deleted = true;
        deleteError = null;
        break;
      }

      deleteError = error;
    }

    if (!deleted) {
      console.error("Delete question error:", deleteError?.message);
      return;
    }

    await loadAllQuizData();
    if (editingQuestionId === questionId) resetQuestionDraft();
  };

  const renderOptionEditor = (option: string, index: number) => {
    const isCorrect = questionDraft.correctAnswerIndex === index;
    const label = `Option ${String.fromCharCode(65 + index)}`;
    return (
      <div
        key={label}
        className={`rounded-2xl border p-4 ${
          isCorrect
            ? "border-emerald-300 bg-emerald-50"
            : "border-slate-200 bg-slate-50"
        }`}
      >
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">
            {label}
          </p>
          <button
            type="button"
            onClick={() =>
              setQuestionDraft((current) => ({
                ...current,
                correctAnswerIndex: index,
              }))
            }
            className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
              isCorrect
                ? "bg-emerald-600 text-white"
                : "border border-slate-200 bg-white text-slate-600 hover:border-emerald-300 hover:text-emerald-700"
            }`}
          >
            {isCorrect ? "Correct Answer" : "Set Correct"}
          </button>
        </div>
        <input
          type="text"
          value={option}
          onChange={(event) => updateQuestionOption(index, event.target.value)}
          placeholder={`Enter ${label.toLowerCase()}`}
          className="mt-3 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-slate-800 outline-none transition focus:border-sky-300"
        />
      </div>
    );
  };

  // ─── QUESTION PAGE VIEW ──────────────────────────────────────────────────────
  if (selectedQuiz) {
    return (
      <>
        <header className="rounded-[2rem] border border-slate-200 bg-gradient-to-r from-white via-sky-50 to-cyan-50 p-6 shadow-[0_24px_70px_rgba(15,23,42,0.06)] lg:p-8">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <p className="text-sm font-semibold uppercase tracking-[0.35em] text-sky-600">
                Quiz Page
              </p>
              <h2 className="mt-3 break-words text-3xl font-bold text-slate-900 sm:text-4xl">
                {selectedQuiz.quizTitle}
              </h2>
              <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-600 sm:text-base">
                Fill the question details for this quiz in this separate page view.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedQuizId(null);
                resetQuestionDraft();
              }}
              className="rounded-2xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition hover:border-sky-200 hover:text-sky-700"
            >
              Back to quiz boxes
            </button>
          </div>
        </header>

        <section className="mt-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-[0_18px_40px_rgba(15,23,42,0.05)]">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h3 className="text-xl font-semibold text-slate-900">
                Quiz Question Page
              </h3>
              <p className="mt-1 text-sm text-slate-500">
                You are adding question details for `{selectedQuiz.quizTitle}`.
              </p>
            </div>
            <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold uppercase tracking-[0.24em] text-emerald-700">
              Active Quiz
            </span>
          </div>

          <div className="mt-6 grid gap-5 md:grid-cols-2">
            <div className="rounded-2xl bg-slate-50 p-4">
              <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">
                Subject
              </p>
              <p className="mt-2 text-lg font-semibold text-slate-900">
                {selectedQuiz.subjectName}
              </p>
            </div>
            <div className="rounded-2xl bg-slate-50 p-4">
              <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">
                Chapter
              </p>
              <p className="mt-2 text-lg font-semibold text-slate-900">
                {selectedQuiz.chapterName}
              </p>
            </div>
          </div>

          <div className="mt-6">
            <label className="block">
              <span className="text-sm font-semibold text-slate-700">
                Question title
              </span>
              <input
                type="text"
                value={questionDraft.questionTitle}
                onChange={(event) =>
                  setQuestionDraft((current) => ({
                    ...current,
                    questionTitle: event.target.value,
                  }))
                }
                placeholder="Enter question title"
                className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-800 outline-none transition focus:border-sky-300 focus:bg-white"
              />
            </label>
          </div>



          <div className="mt-6">
            <h4 className="text-lg font-semibold text-slate-900">
              Options And Correct Answer
            </h4>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {questionDraft.options.map((option, index) =>
                renderOptionEditor(option, index)
              )}
            </div>
          </div>

          <div className="mt-6 rounded-3xl bg-slate-50 p-5">
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={saveQuestion}
                disabled={!canSaveQuestion || loading}
                className={`rounded-2xl px-5 py-3 text-sm font-semibold transition ${
                  canSaveQuestion && !loading
                    ? "bg-slate-900 text-white hover:bg-slate-700"
                    : "cursor-not-allowed bg-slate-200 text-slate-400"
                }`}
              >
                {loading
                  ? "Saving..."
                  : editingQuestionId !== null
                  ? "Update question"
                  : "Add question"}
              </button>
              {editingQuestionId !== null ? (
                <button
                  type="button"
                  onClick={resetQuestionDraft}
                  className="rounded-2xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition hover:border-sky-200 hover:text-sky-700"
                >
                  Cancel edit
                </button>
              ) : null}
            </div>
          </div>
        </section>

        <section className="mt-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-[0_18px_40px_rgba(15,23,42,0.05)]">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h3 className="text-xl font-semibold text-slate-900">
                Bottom Quiz View
              </h3>
              <p className="mt-1 text-sm text-slate-500">
                Questions added inside this quiz will appear here at the bottom.
              </p>
            </div>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold uppercase tracking-[0.24em] text-slate-500">
              {selectedQuiz.questions.length} Questions
            </span>
          </div>

          {selectedQuiz.questions.length > 0 ? (
            <div className="mt-6 grid gap-4 xl:grid-cols-2">
              {selectedQuiz.questions.map((question, qIndex) => (
                <article
                  key={question.id}
                  className="min-w-0 overflow-hidden rounded-[1.75rem] border border-slate-200 bg-slate-50 p-5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-400">
                      Quiz Question {qIndex + 1}
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => editQuestion(question.id)}
                        className="rounded-full bg-sky-100 px-3 py-1 text-xs font-semibold text-sky-700 transition hover:bg-sky-200"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteQuestion(question.id)}
                        className="rounded-full bg-rose-100 px-3 py-1 text-xs font-semibold text-rose-700 transition hover:bg-rose-200"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                  <h4 className="mt-3 min-w-0 whitespace-normal break-words text-xl font-semibold leading-8 text-slate-900">
                    {question.questionTitle}
                  </h4>

                  <div className="mt-4 flex flex-wrap gap-2">
                    <span className="max-w-full break-all rounded-full bg-slate-200 px-3 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-slate-700">
                      {selectedQuiz.quizTitle}
                    </span>
                    <span className="max-w-full break-all rounded-full bg-amber-100 px-3 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-amber-700">
                      Standard {selectedQuiz.standard}
                    </span>
                    <span className="max-w-full break-all rounded-full bg-violet-100 px-3 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-violet-700">
                      {selectedQuiz.chapterName}
                    </span>
                  </div>

                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    {question.options.map((option, index) => {
                      const isCorrect = question.correctAnswerIndex === index;
                      let tone =
                        "border-slate-200 bg-white text-slate-600";
                      if (isCorrect) {
                        tone =
                          "border-emerald-300 bg-emerald-100 text-emerald-800";
                      }

                      return (
                        <div
                          key={`${question.id}-${index}`}
                          className={`rounded-2xl border px-4 py-3 text-left text-sm font-medium ${tone}`}
                        >
                          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-400">
                            Option {String.fromCharCode(65 + index)}
                          </p>
                          <p className="mt-2 whitespace-normal break-words">
                            {option}
                          </p>
                          {isCorrect ? (
                            <p className="mt-2 text-xs font-semibold text-emerald-700">
                              Correct Answer
                            </p>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="mt-6 rounded-[1.75rem] border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
              <h4 className="text-xl font-semibold text-slate-900">
                No question added yet
              </h4>
              <p className="mt-2 text-sm text-slate-500">
                Fill the question details above and click `Add question` in this
                page.
              </p>
            </div>
          )}
        </section>
      </>
    );
  }

  // ─── MAIN QUIZ BOX PAGE VIEW ─────────────────────────────────────────────────
  return (
    <>
      <header className="rounded-[2rem] border border-slate-200 bg-gradient-to-r from-white via-sky-50 to-cyan-50 p-6 shadow-[0_24px_70px_rgba(15,23,42,0.06)] lg:p-8">
        <div className="flex flex-col gap-4">
          <p className="text-sm font-semibold uppercase tracking-[0.35em] text-sky-600">
            Add Quiz
          </p>
          <h2 className="text-3xl font-bold text-slate-900 sm:text-4xl">
            Create quize
          </h2>
          <p className="max-w-3xl text-sm leading-6 text-slate-600 sm:text-base">
            First add the quiz title, subject, chapter, and standard. Then click
            a quiz box below to open its question page.
          </p>
        </div>
      </header>

      <section className="mt-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-[0_18px_40px_rgba(15,23,42,0.05)]">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h3 className="text-xl font-semibold text-slate-900">
              Quiz Details
            </h3>
            <p className="mt-1 text-sm text-slate-500">
              Fill the top details and click add quiz to create a quiz box at
              the bottom.
            </p>
          </div>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold uppercase tracking-[0.24em] text-slate-500">
            {editingQuizId !== null ? "Edit Quiz" : "New Quiz"}
          </span>
        </div>

        <div className="mt-6 grid gap-5 md:grid-cols-2">
          <label className="block">
            <span className="text-sm font-semibold text-slate-700">
              Quiz title
            </span>
            <input
              type="text"
              value={boxDraft.quizTitle}
              onChange={(event) =>
                setBoxDraft((current) => ({
                  ...current,
                  quizTitle: event.target.value,
                }))
              }
              placeholder="Enter quiz title"
              className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-800 outline-none transition focus:border-sky-300 focus:bg-white"
            />
          </label>

          <label className="block">
            <span className="text-sm font-semibold text-slate-700">
              Standard
            </span>
            <select
              value={boxDraft.standard}
              onChange={(event) =>
                setBoxDraft((current) => ({
                  ...current,
                  standard: event.target.value,
                }))
              }
              className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-800 outline-none transition focus:border-sky-300 focus:bg-white"
            >
              <option value="">Select standard</option>
              {standardOptions.map((standardOption) => (
                <option key={standardOption} value={standardOption}>
                  {standardOption}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="text-sm font-semibold text-slate-700">
              Subject name
            </span>
            <select
              value={boxDraft.subjectName}
              onChange={(event) =>
                setBoxDraft((current) => ({
                  ...current,
                  subjectName: event.target.value,
                  chapterName: "",
                }))
              }
              className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-800 outline-none transition focus:border-sky-300 focus:bg-white"
            >
              <option value="">Select subject</option>
              {subjectOptions.map((subjectOption) => (
                <option key={subjectOption} value={subjectOption}>
                  {subjectOption}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="text-sm font-semibold text-slate-700">
              Chapter name
            </span>
            <div className="relative mt-2" ref={chapterMenuRef}>
              <div
                className={`rounded-[1.6rem] border bg-slate-50 transition ${
                  isSubjectSelected
                    ? "border-slate-200 focus-within:border-sky-300 focus-within:bg-white"
                    : "border-slate-200 bg-slate-100"
                }`}
              >
                <div className="flex items-center gap-3 px-4 py-3">
                  <input
                    type="text"
                    value={boxDraft.chapterName}
                    onFocus={() => {
                      if (isSubjectSelected) setChapterMenuOpen(true);
                    }}
                    onChange={(event) => {
                      setBoxDraft((current) => ({
                        ...current,
                        chapterName: event.target.value,
                      }));
                      if (isSubjectSelected) setChapterMenuOpen(true);
                    }}
                    placeholder={
                      isSubjectSelected
                        ? "Select or type chapter name"
                        : "Select subject first"
                    }
                    disabled={!isSubjectSelected}
                    className="w-full bg-transparent text-slate-800 outline-none placeholder:text-slate-400 disabled:cursor-not-allowed disabled:text-slate-400"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!isSubjectSelected) return;
                      setChapterMenuOpen((current) => !current);
                    }}
                    disabled={!isSubjectSelected}
                    className="rounded-full p-1 text-slate-500 transition hover:bg-slate-200 hover:text-slate-700 disabled:cursor-not-allowed disabled:text-slate-300"
                    aria-label="Toggle chapter options"
                  >
                    <svg
                      className={`h-5 w-5 transition ${chapterMenuOpen ? "rotate-180" : ""}`}
                      viewBox="0 0 20 20"
                      fill="currentColor"
                      aria-hidden="true"
                    >
                      <path
                        fillRule="evenodd"
                        d="M5.23 7.21a.75.75 0 0 1 1.06.02L10 11.17l3.71-3.94a.75.75 0 1 1 1.08 1.04l-4.25 4.5a.75.75 0 0 1-1.08 0l-4.25-4.5a.75.75 0 0 1 .02-1.06Z"
                        clipRule="evenodd"
                      />
                    </svg>
                  </button>
                </div>
              </div>

              {isSubjectSelected && chapterMenuOpen ? (
                <div className="absolute z-20 mt-3 w-full overflow-hidden rounded-[1.6rem] border border-sky-100 bg-white shadow-[0_24px_48px_rgba(15,23,42,0.14)]">
                  <div className="border-b border-slate-100 bg-gradient-to-r from-sky-50 to-cyan-50 px-4 py-3">
                    <p className="text-xs font-semibold uppercase tracking-[0.24em] text-sky-600">
                      Chapter Suggestions
                    </p>
                    <p className="mt-1 text-sm text-slate-500">
                      {visibleChapterRecords.length} chapter
                      {visibleChapterRecords.length === 1 ? "" : "s"} for {boxDraft.subjectName}
                    </p>
                  </div>

                  {visibleChapterRecords.length > 0 ? (
                    <div className="max-h-64 overflow-y-auto p-2">
                      {visibleChapterRecords.map((chapter) => {
                        const active =
                          chapter.chapterName.toLowerCase() ===
                          boxDraft.chapterName.trim().toLowerCase();

                        return (
                          <button
                            key={chapter.id}
                            type="button"
                            onClick={() => {
                              setBoxDraft((current) => ({
                                ...current,
                                chapterName: chapter.chapterName,
                              }));
                              setChapterMenuOpen(false);
                            }}
                            className={`flex w-full items-center justify-between rounded-2xl px-4 py-3 text-left transition ${
                              active
                                ? "bg-sky-100 text-sky-800"
                                : "text-slate-700 hover:bg-slate-50"
                            }`}
                          >
                            <span className="font-medium">{chapter.chapterName}</span>
                            {active ? (
                              <span className="rounded-full bg-white px-2 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-sky-600">
                                Selected
                              </span>
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="px-4 py-5 text-sm text-slate-500">
                      No matching chapter found. You can still type a new chapter name.
                    </div>
                  )}
                </div>
              ) : null}
            </div>
            {selectedSubjectRecord ? (
              <p className="mt-2 text-xs text-slate-500">
                Showing chapters from Supabase for {selectedSubjectRecord.subjectName}
                {boxDraft.standard ? `, standard ${boxDraft.standard}` : ""}.
              </p>
            ) : null}
          </label>

          <label className="block">
            <span className="text-sm font-semibold text-slate-700">
              Mode
            </span>
            <select
              value={boxDraft.mode}
              onChange={(event) =>
                setBoxDraft((current) => ({
                  ...current,
                  mode: event.target.value,
                }))
              }
              className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-800 outline-none transition focus:border-sky-300 focus:bg-white"
            >
              <option value="book-back">book-back</option>
              <option value="interior">interior</option>
            </select>
          </label>
        </div>

        <div className="mt-6 rounded-3xl bg-slate-50 p-5">
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={saveBox}
              disabled={!canSaveBox || loading}
              className={`rounded-2xl px-5 py-3 text-sm font-semibold transition ${
                canSaveBox && !loading
                  ? "bg-slate-900 text-white hover:bg-slate-700"
                  : "cursor-not-allowed bg-slate-200 text-slate-400"
              }`}
            >
              {loading
                ? "Saving..."
                : editingQuizId !== null
                ? "Update quiz box"
                : "Add quiz"}
            </button>
            {editingQuizId !== null ? (
              <button
                type="button"
                onClick={resetBoxDraft}
                className="rounded-2xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition hover:border-sky-200 hover:text-sky-700"
              >
                Cancel edit
              </button>
            ) : null}
          </div>
        </div>
      </section>

      <section className="mt-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-[0_18px_40px_rgba(15,23,42,0.05)]">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h3 className="text-xl font-semibold text-slate-900">Quiz</h3>
            <p className="mt-1 text-sm text-slate-500">
              Filter subject-wise quizzes here, and use edit or delete on each
              quiz box.
            </p>
          </div>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold uppercase tracking-[0.24em] text-slate-500">
            {filteredBoxes.length} Boxes
          </span>
        </div>

        <div className="mt-6 max-w-sm">
          <label className="block">
            <span className="text-sm font-semibold text-slate-700">
              Filter By Subject
            </span>
            <select
              value={subjectFilter}
              onChange={(event) => setSubjectFilter(event.target.value)}
              className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-800 outline-none transition focus:border-sky-300 focus:bg-white"
            >
              <option>All Subjects</option>
              {subjectFilterOptions.map((subjectOption) => (
                <option key={subjectOption} value={subjectOption}>
                  {subjectOption}
                </option>
              ))}
            </select>
          </label>
        </div>

        {filteredBoxes.length > 0 ? (
          <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {filteredBoxes.map((quiz, index) => (
              <article
                key={quiz.id}
                className={`rounded-[1.75rem] border p-5 transition ${cardTone(
                  selectedQuizId === quiz.id
                )}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <p className="text-sm font-semibold uppercase tracking-[0.22em] text-slate-400">
                    Quiz {index + 1}
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => editBox(quiz.id)}
                      className="rounded-full bg-sky-100 px-3 py-1 text-xs font-semibold text-sky-700 transition hover:bg-sky-200"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteBox(quiz.id)}
                      disabled={deletingQuizId === quiz.id}
                      className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                        deletingQuizId === quiz.id
                          ? "cursor-not-allowed bg-slate-200 text-slate-400"
                          : "bg-rose-100 text-rose-700 hover:bg-rose-200"
                      }`}
                    >
                      {deletingQuizId === quiz.id ? "Deleting..." : "Delete"}
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setSelectedQuizId(quiz.id);
                    resetQuestionDraft();
                  }}
                  className="mt-4 block w-full text-left"
                >
                  <h4 className="break-words text-2xl font-semibold text-slate-900">
                    {quiz.quizTitle}
                  </h4>

                  <div className="mt-4 flex flex-wrap gap-2">
                    <span className="rounded-full bg-slate-200 px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em] text-slate-700">
                      {quiz.subjectName}
                    </span>
                    <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em] text-amber-700">
                      Standard {quiz.standard}
                    </span>
                    <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em] text-emerald-700">
                      {quiz.questions.length} Questions
                    </span>
                    <span className="rounded-full bg-cyan-100 px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em] text-cyan-700">
                      {quiz.mode || "book-back"}
                    </span>
                  </div>

                  <div className="mt-5 space-y-2 text-sm text-slate-600">
                    <p className="break-words">
                      <span className="font-semibold text-slate-700">Chapter:</span>{" "}
                      {quiz.chapterName}
                    </p>
                    <p className="text-xs uppercase tracking-[0.18em] text-sky-600">
                      Tap to manage questions
                    </p>
                  </div>
                </button>

                <div className="mt-4">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedQuizId(quiz.id);
                      resetQuestionDraft();
                    }}
                    className="w-full rounded-2xl border border-sky-200 bg-white px-4 py-2 text-sm font-semibold text-sky-700 transition hover:bg-sky-50"
                  >
                    Open Quiz
                  </button>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="mt-6 rounded-[1.75rem] border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
            <h4 className="text-xl font-semibold text-slate-900">
              No quiz box found
            </h4>
            <p className="mt-2 text-sm text-slate-500">
              Change the subject filter or add a new quiz box.
            </p>
          </div>
        )}
      </section>
    </>
  );
}

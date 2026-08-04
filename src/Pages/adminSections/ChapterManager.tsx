import { useEffect, useMemo, useState } from "react";
import { supabase } from "../../lib/supabaseClient";

type Standard = "10th" | "12th";
type DbStandard = "10" | "12";
type SortOption = "Added Order" | "Chapter Name";

type SubjectRow = {
  id: string;
  standard: DbStandard;
  subject_name: string;
};

type ChapterRow = {
  id: string;
  subject_id: string;
  name: string;
  chapter_no: number | null;
  created_at: string | null;
  updated_at: string | null;
  subjects: SubjectRow | null;
};

type ChapterQueryRow = {
  id: string;
  subject_id: string;
  name: string;
  chapter_no: number | null;
  created_at: string | null;
  updated_at: string | null;
  subjects: SubjectRow[] | SubjectRow | null;
};

type ChapterForm = {
  standard: Standard;
  subjectId: string;
  chapterName: string;
  chapterNo: number | string;
};

const standardOptions: Array<{ value: Standard; label: string }> = [
  { value: "10th", label: "10" },
  { value: "12th", label: "12" },
];

const mapDbStandardToUi = (standard: DbStandard): Standard =>
  standard === "10" ? "10th" : "12th";

const mapUiStandardToDb = (standard: Standard): DbStandard =>
  standard === "10th" ? "10" : "12";

const getNextChapterNo = (
  subjectId: string,
  chaptersList: ChapterRow[],
): number => {
  if (!subjectId) return 1;
  const matching = chaptersList.filter((c) => c.subject_id === subjectId);
  if (matching.length === 0) return 1;
  const maxNo = Math.max(...matching.map((c) => c.chapter_no ?? 0));
  return maxNo > 0 ? maxNo + 1 : matching.length + 1;
};

const formatTimestamp = (value: string | null) => {
  if (!value) {
    return "Recently updated";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Recently updated";
  }

  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

const getInitialForm = (
  subjects: SubjectRow[],
  standard: Standard,
  chaptersList: ChapterRow[] = [],
): ChapterForm => {
  const matchingSubjects = subjects.filter(
    (subject) => subject.standard === mapUiStandardToDb(standard),
  );

  const initialSubjectId = matchingSubjects[0]?.id ?? "";

  return {
    standard,
    subjectId: initialSubjectId,
    chapterName: "",
    chapterNo: getNextChapterNo(initialSubjectId, chaptersList),
  };
};

export default function ChapterManager() {
  const [selectedStandard, setSelectedStandard] = useState<Standard>("10th");
  const [selectedSubjectId, setSelectedSubjectId] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingChapterId, setEditingChapterId] = useState<string | null>(null);
  const [formMessage, setFormMessage] = useState("");
  const [subjects, setSubjects] = useState<SubjectRow[]>([]);
  const [chapters, setChapters] = useState<ChapterRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [sortOption, setSortOption] = useState<SortOption>("Added Order");
  const [form, setForm] = useState<ChapterForm>(getInitialForm([], "10th"));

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

  const formSubjects = useMemo(
    () =>
      subjects.filter(
        (subject) => subject.standard === mapUiStandardToDb(form.standard),
      ),
    [form.standard, subjects],
  );

  const filteredChapters = useMemo(() => {
    const normalizedSearch = searchTerm.trim().toLowerCase();

    const next = chapters
      .filter((chapter) => {
        if (selectedSubject?.id && chapter.subject_id !== selectedSubject.id) {
          return false;
        }

        if (!normalizedSearch) {
          return true;
        }

        return chapter.name.toLowerCase().includes(normalizedSearch);
      })
      .slice();

    next.sort((first, second) => {
      if (sortOption === "Chapter Name") {
        return first.name.localeCompare(second.name);
      }

      return (
        new Date(first.created_at ?? first.updated_at ?? 0).getTime() -
        new Date(second.created_at ?? second.updated_at ?? 0).getTime()
      );
    });

    return next;
  }, [chapters, searchTerm, selectedSubject, sortOption]);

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

    const subjectRows = (data ?? []) as SubjectRow[];
    setSubjects(subjectRows);
    return subjectRows;
  };

  const fetchChapters = async () => {
    const { data, error } = await supabase
      .from("chapters")
      .select(
        "id, subject_id, name, chapter_no, created_at, updated_at, subjects(id, standard, subject_name)",
      )
      .order("chapter_no", { ascending: true })
      .order("created_at", { ascending: true });

    if (error) {
      console.error("Supabase chapters fetch error:", error);
      setFormMessage(error.message || "Unable to load chapters.");
      return;
    }

    const normalizedChapters = ((data ?? []) as ChapterQueryRow[]).map(
      (chapter) => ({
        ...chapter,
        subjects: Array.isArray(chapter.subjects)
          ? (chapter.subjects[0] ?? null)
          : chapter.subjects,
      }),
    );

    setChapters(normalizedChapters);
  };

  useEffect(() => {
    const loadData = async () => {
      setIsLoading(true);
      const loadedSubjects = await fetchSubjects();
      await fetchChapters();

      setSelectedSubjectId((current) => {
        const currentStillVisible = loadedSubjects.some(
          (subject) =>
            subject.id === current &&
            subject.standard === mapUiStandardToDb(selectedStandard),
        );

        if (currentStillVisible) {
          return current;
        }

        return (
          loadedSubjects.find(
            (subject) =>
              subject.standard === mapUiStandardToDb(selectedStandard),
          )?.id ?? ""
        );
      });

      setIsLoading(false);
    };

    void loadData();
  }, []);

  useEffect(() => {
    if (!visibleSubjects.some((subject) => subject.id === selectedSubjectId)) {
      setSelectedSubjectId(visibleSubjects[0]?.id ?? "");
    }
  }, [selectedSubjectId, visibleSubjects]);

  const openModal = () => {
    setEditingChapterId(null);
    setForm(getInitialForm(subjects, selectedStandard, chapters));
    setFormMessage("");
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setEditingChapterId(null);
    setFormMessage("");
    setIsModalOpen(false);
  };

  const handleStandardChange = (standard: Standard) => {
    setSelectedStandard(standard);
    setSearchTerm("");
  };

  const handleFormChange = <K extends keyof ChapterForm>(
    key: K,
    value: ChapterForm[K],
  ) => {
    setFormMessage("");

    if (key === "standard") {
      const nextStandard = value as Standard;
      const nextSubjects = subjects.filter(
        (subject) => subject.standard === mapUiStandardToDb(nextStandard),
      );
      const nextSubjectId = nextSubjects[0]?.id ?? "";

      setForm({
        standard: nextStandard,
        subjectId: nextSubjectId,
        chapterName: form.chapterName,
        chapterNo: editingChapterId
          ? form.chapterNo
          : getNextChapterNo(nextSubjectId, chapters),
      });
      return;
    }

    if (key === "subjectId") {
      const nextSubjectId = value as string;
      setForm((current) => ({
        ...current,
        subjectId: nextSubjectId,
        chapterNo: editingChapterId
          ? current.chapterNo
          : getNextChapterNo(nextSubjectId, chapters),
      }));
      return;
    }

    setForm((current) => ({ ...current, [key]: value }));
  };

  const handleCreateOrUpdateChapter = async () => {
    const trimmedChapterName = form.chapterName.trim();

    if (!form.subjectId || !trimmedChapterName) {
      setFormMessage("Please select a subject and enter the chapter name.");
      return;
    }

    const parsedChapterNo =
      Number(form.chapterNo) || getNextChapterNo(form.subjectId, chapters);

    const isDuplicate = chapters.some(
      (chapter) =>
        chapter.id !== editingChapterId &&
        chapter.subject_id === form.subjectId &&
        chapter.name.toLowerCase() === trimmedChapterName.toLowerCase(),
    );

    if (isDuplicate) {
      setFormMessage("This chapter already exists for the selected subject.");
      return;
    }

    const confirmed = globalThis.confirm(
      editingChapterId
        ? "Do you want to save these chapter changes?"
        : "Do you want to add this chapter?",
    );

    if (!confirmed) {
      return;
    }

    setIsSubmitting(true);
    setFormMessage("");

    if (editingChapterId) {
      const { error } = await supabase
        .from("chapters")
        .update({
          subject_id: form.subjectId,
          name: trimmedChapterName,
          chapter_no: parsedChapterNo,
          updated_at: new Date().toISOString(),
        })
        .eq("id", editingChapterId);

      if (error) {
        console.error("Supabase chapters update error:", error);
        setFormMessage(error.message || "Unable to update chapter.");
        setIsSubmitting(false);
        return;
      }
    } else {
      const { error } = await supabase.from("chapters").insert({
        subject_id: form.subjectId,
        name: trimmedChapterName,
        chapter_no: parsedChapterNo,
      });

      if (error) {
        console.error("Supabase chapters insert error:", error);
        setFormMessage(error.message || "Unable to add chapter.");
        setIsSubmitting(false);
        return;
      }
    }

    await fetchChapters();
    const selectedFormSubject = subjects.find(
      (subject) => subject.id === form.subjectId,
    );
    if (selectedFormSubject) {
      setSelectedStandard(mapDbStandardToUi(selectedFormSubject.standard));
      setSelectedSubjectId(selectedFormSubject.id);
    }
    setSearchTerm("");
    setIsSubmitting(false);
    closeModal();
  };

  const handleEditChapter = (chapterId: string) => {
    const chapter = chapters.find((item) => item.id === chapterId);

    if (!chapter || !chapter.subjects) {
      return;
    }

    const confirmed = globalThis.confirm("Do you want to edit this chapter?");
    if (!confirmed) {
      return;
    }

    setForm({
      standard: mapDbStandardToUi(chapter.subjects.standard),
      subjectId: chapter.subject_id,
      chapterName: chapter.name,
      chapterNo: chapter.chapter_no ?? 1,
    });
    setEditingChapterId(chapter.id);
    setFormMessage("");
    setIsModalOpen(true);
  };

  const handleDeleteChapter = async (chapterId: string) => {
    const confirmed = globalThis.confirm("Do you want to delete this chapter?");
    if (!confirmed) {
      return;
    }

    const { error } = await supabase
      .from("chapters")
      .delete()
      .eq("id", chapterId);

    if (error) {
      console.error("Supabase chapters delete error:", error);
      setFormMessage(error.message || "Unable to delete chapter.");
      return;
    }

    await fetchChapters();
  };

  return (
    <div className="min-h-full">
      <div className="mx-auto w-full space-y-5 rounded-[2rem] bg-white p-5 shadow-[0_24px_80px_rgba(15,23,42,0.08)] md:p-7">
        <section className="rounded-[1.8rem] bg-white p-5 shadow-[0_18px_45px_rgba(59,130,246,0.08)]">
          <div className="flex flex-col gap-5">
            <div className="flex-1">
              <p className="text-xs font-bold uppercase tracking-[0.35em] text-[#2d63ea]">
                Select Standard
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
          </div>

          {formMessage && !isModalOpen ? (
            <div className="mt-6 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-600">
              {formMessage}
            </div>
          ) : null}

          <div className="mt-6 rounded-[1.8rem] bg-[#f7fbff] p-5">
            <p className="text-xs font-bold uppercase tracking-[0.35em] text-[#2d63ea]">
              Subject
            </p>
            {visibleSubjects.length === 0 ? (
              <p className="mt-4 text-sm text-slate-500">
                No subject found for this standard. Add subject first, then
                chapters can be linked to it.
              </p>
            ) : (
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
            )}
          </div>
        </section>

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
                  {filteredChapters.length} Chapters
                </p>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-1">
              <div className="rounded-2xl bg-[#edf5ff] px-5 py-4">
                <p className="text-2xl font-bold text-slate-900">
                  {filteredChapters.length}
                </p>
                <p className="mt-1 text-sm font-semibold text-slate-500">
                  Visible Chapters
                </p>
              </div>
              <button
                type="button"
                onClick={openModal}
                disabled={visibleSubjects.length === 0}
                className="rounded-2xl bg-gradient-to-r from-[#2d63ea] to-[#3da2ff] px-6 py-3 text-base font-semibold text-white shadow-[0_16px_40px_rgba(45,99,234,0.28)] transition hover:translate-y-[-1px] disabled:cursor-not-allowed disabled:opacity-60"
              >
                Add Chapter
              </button>
            </div>
          </div>
        </section>

        <section className="rounded-[1.8rem] bg-white p-5 shadow-[0_18px_45px_rgba(59,130,246,0.08)]">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <label className="relative block w-full xl:max-w-md">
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
                placeholder="Search chapters by name..."
                className="w-full rounded-2xl border border-slate-200 bg-white py-3 pl-12 pr-4 text-sm text-slate-700 outline-none transition focus:border-sky-300"
              />
            </label>

            <select
              value={sortOption}
              onChange={(event) =>
                setSortOption(event.target.value as SortOption)
              }
              className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-700 outline-none transition focus:border-sky-300"
            >
              <option value="Added Order">Sort by: Added Order</option>
              <option value="Chapter Name">Sort by: Chapter Name</option>
            </select>
          </div>

          <div className="mt-5 overflow-hidden rounded-[1.6rem] border border-slate-100">
            <div className="overflow-x-auto">
              <table className="min-w-[760px] w-full border-collapse">
                <thead>
                  <tr className="bg-[#f8fbff] text-left text-xs font-bold uppercase tracking-[0.2em] text-slate-400">
                    <th className="px-4 py-4">No.</th>
                    <th className="px-4 py-4">Chapter Name</th>
                    <th className="px-4 py-4">Subject</th>
                    <th className="px-4 py-4">Updated</th>
                    <th className="px-4 py-4 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {isLoading ? (
                    <tr>
                      <td colSpan={5} className="px-6 py-14 text-center">
                        <p className="text-xl font-semibold text-slate-800">
                          Loading chapters...
                        </p>
                        <p className="mt-2 text-sm text-slate-500">
                          Fetching chapters from Supabase.
                        </p>
                      </td>
                    </tr>
                  ) : filteredChapters.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-6 py-14 text-center">
                        <p className="text-xl font-semibold text-slate-800">
                          No chapters found.
                        </p>
                        <p className="mt-2 text-sm text-slate-500">
                          Add a chapter and it will be stored in Supabase for
                          the selected subject.
                        </p>
                      </td>
                    </tr>
                  ) : (
                    filteredChapters.map((chapter, index) => (
                      <tr
                        key={chapter.id}
                        className="border-t border-slate-100 bg-white text-sm text-slate-600"
                      >
                        <td className="px-4 py-4">
                          <span className="inline-flex min-w-10 justify-center rounded-xl bg-[#edf5ff] px-3 py-2 font-bold text-[#2d63ea]">
                            {chapter.chapter_no ? `Ch ${chapter.chapter_no}` : index + 1}
                          </span>
                        </td>
                        <td className="px-4 py-4">
                          <div className="min-w-0 max-w-[320px]">
                            <p className="truncate font-semibold text-slate-900">
                              {chapter.name}
                            </p>
                          </div>
                        </td>
                        <td className="px-4 py-4 font-medium text-slate-500">
                          {chapter.subjects?.subject_name ?? "Unknown Subject"}
                        </td>
                        <td className="px-4 py-4 font-medium text-slate-500">
                          {formatTimestamp(
                            chapter.updated_at ?? chapter.created_at,
                          )}
                        </td>
                        <td className="px-4 py-4">
                          <div className="flex items-center justify-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleEditChapter(chapter.id)}
                              className="flex h-10 w-10 items-center justify-center rounded-xl border border-sky-200 bg-sky-50 text-sky-600 transition hover:bg-sky-100"
                              aria-label={`Edit ${chapter.name}`}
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
                                void handleDeleteChapter(chapter.id)
                              }
                              className="flex h-10 w-10 items-center justify-center rounded-xl border border-rose-200 bg-rose-50 text-rose-500 transition hover:bg-rose-100"
                              aria-label={`Delete ${chapter.name}`}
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
          <div className="relative w-full max-w-2xl rounded-[2rem] bg-white p-6 shadow-[0_30px_90px_rgba(15,23,42,0.24)] sm:p-8">
            <button
              type="button"
              onClick={closeModal}
              aria-label="Close add chapter form"
              className="absolute right-5 top-5 flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-lg font-bold text-slate-500 transition hover:bg-rose-50 hover:text-rose-500"
            >
              x
            </button>

            <div className="pr-12">
              <p className="text-xs font-bold uppercase tracking-[0.35em] text-[#2d63ea]">
                {editingChapterId === null ? "Add Chapter" : "Edit Chapter"}
              </p>
              <p className="mt-3 text-base text-slate-500">
                Select the subject and enter the chapter name.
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
                  Chapter No.
                </span>
                <input
                  type="number"
                  min="1"
                  value={form.chapterNo}
                  onChange={(event) =>
                    handleFormChange("chapterNo", event.target.value)
                  }
                  placeholder="e.g. 1"
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-base text-slate-700 outline-none transition focus:border-sky-300 focus:bg-white"
                />
              </label>

              <label className="block">
                <span className="mb-2 block text-sm font-semibold text-slate-700">
                  Chapter Name
                </span>
                <input
                  type="text"
                  value={form.chapterName}
                  onChange={(event) =>
                    handleFormChange("chapterName", event.target.value)
                  }
                  placeholder="Enter chapter name"
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-base text-slate-700 outline-none transition focus:border-sky-300 focus:bg-white"
                />
              </label>
            </div>

            <div className="mt-8 flex justify-end">
              <button
                type="button"
                onClick={() => void handleCreateOrUpdateChapter()}
                disabled={isSubmitting}
                className="rounded-2xl bg-gradient-to-r from-[#2d63ea] to-[#3da2ff] px-8 py-3 text-base font-semibold text-white shadow-[0_16px_40px_rgba(45,99,234,0.28)] transition hover:translate-y-[-1px] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSubmitting
                  ? "Saving..."
                  : editingChapterId === null
                    ? "Add Chapter"
                    : "Save"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

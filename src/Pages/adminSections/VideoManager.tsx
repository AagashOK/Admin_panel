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
  question_name?: string | null;
  question?: string | null;
  question_text?: string | null;
  question_title?: string | null;
  title?: string | null;
  name?: string | null;
  mode: string | null;
  created_at: string | null;
  updated_at: string | null;
  subjects: SubjectRow | null;
  chapters: ChapterRow | null;
};

type QuestionQueryRow = Omit<QuestionRow, "subjects" | "chapters"> & {
  subjects: SubjectRow[] | SubjectRow | null;
  chapters: ChapterRow[] | ChapterRow | null;
};

type VideoRow = {
  id: string;
  duration_seconds: number | null;
  question_id: string | null;
  video_url: string | null;
  dislike_count: number | null;
  created_at: string | null;
  updated_at: string | null;
};

type EnrichedVideoRow = VideoRow & {
  questions: QuestionRow | null;
};

type VideoForm = {
  standard: Standard;
  subjectId: string;
  chapterId: string;
  questionId: string;
  videoUrl: string;
  durationMinutes: string;
};

type YouTubeVideosApiResponse = {
  items?: Array<{
    contentDetails?: {
      duration?: string;
    };
  }>;
  error?: {
    message?: string;
  };
};

const standardOptions: Array<{ value: Standard; label: string }> = [
  { value: "10th", label: "10" },
  { value: "12th", label: "12" },
];

const youtubeApiKey = import.meta.env.VITE_YOUTUBE_API_KEY as
  | string
  | undefined;

const mapDbStandardToUi = (standard: DbStandard): Standard =>
  standard === "10" ? "10th" : "12th";
const mapUiStandardToDb = (standard: Standard): DbStandard =>
  standard === "10th" ? "10" : "12";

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

const getInitialForm = (
  subjects: SubjectRow[],
  chapters: ChapterRow[],
  _questions: QuestionRow[],
  standard: Standard,
): VideoForm => {
  const matchingSubjects = subjects.filter(
    (subject) => subject.standard === mapUiStandardToDb(standard),
  );
  const selectedSubjectId = matchingSubjects[0]?.id ?? "";
  const matchingChapters = chapters.filter(
    (chapter) => chapter.subject_id === selectedSubjectId,
  );
  const selectedChapterId = matchingChapters[0]?.id ?? "";

  return {
    standard,
    subjectId: selectedSubjectId,
    chapterId: selectedChapterId,
    questionId: "",
    videoUrl: "",
    durationMinutes: "",
  };
};

const toIntegerOrNull = (value: string) => {
  const trimmedValue = value.trim();
  if (!trimmedValue) return null;

  const parsedValue = Number(trimmedValue);
  if (!Number.isInteger(parsedValue) || parsedValue < 0) return null;

  return parsedValue;
};

const extractYouTubeVideoId = (value: string) => {
  const trimmedValue = value.trim();
  if (!trimmedValue) return null;

  try {
    const url = new URL(trimmedValue);
    const host = url.hostname.replace(/^www\./, "").toLowerCase();

    if (host === "youtu.be") {
      return url.pathname.split("/").filter(Boolean)[0] ?? null;
    }

    if (
      host === "youtube.com" ||
      host === "m.youtube.com" ||
      host === "music.youtube.com"
    ) {
      if (url.pathname === "/watch") {
        return url.searchParams.get("v");
      }

      const pathParts = url.pathname.split("/").filter(Boolean);
      if (["embed", "shorts", "live"].includes(pathParts[0] ?? "")) {
        return pathParts[1] ?? null;
      }
    }
  } catch {
    return null;
  }

  return null;
};

const parseYouTubeDurationToSeconds = (value: string) => {
  const match = value.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!match) return null;

  const hours = Number(match[1] ?? 0);
  const minutes = Number(match[2] ?? 0);
  const seconds = Number(match[3] ?? 0);

  return hours * 3600 + minutes * 60 + seconds;
};

const loadYouTubeIframeApi = (): Promise<void> => {
  return new Promise((resolve) => {
    if ((globalThis as any).YT && (globalThis as any).YT.Player) {
      resolve();
      return;
    }

    const existingScript = document.getElementById("youtube-iframe-api-script");
    if (!existingScript) {
      const script = document.createElement("script");
      script.id = "youtube-iframe-api-script";
      script.src = "https://www.youtube.com/iframe_api";
      document.body.appendChild(script);
    }

    const previousCallback = (globalThis as any).onYouTubeIframeAPIReady;
    (globalThis as any).onYouTubeIframeAPIReady = () => {
      if (typeof previousCallback === "function") {
        previousCallback();
      }
      resolve();
    };

    globalThis.setTimeout(() => {
      if ((globalThis as any).YT && (globalThis as any).YT.Player) {
        resolve();
      }
    }, 1500);
  });
};

const fetchYouTubeDurationViaIframe = (
  videoId: string,
): Promise<number | null> => {
  return new Promise((resolve) => {
    void (async () => {
      try {
        await loadYouTubeIframeApi();

        const YT = (globalThis as any).YT;
        if (!YT || !YT.Player) {
          resolve(null);
          return;
        }

        const container = document.createElement("div");
        container.style.position = "absolute";
        container.style.top = "-9999px";
        container.style.left = "-9999px";
        container.style.width = "1px";
        container.style.height = "1px";
        container.style.opacity = "0";
        container.style.pointerEvents = "none";

        const divId = `yt-player-temp-${Date.now()}`;
        container.id = divId;
        document.body.appendChild(container);

        let player: any = null;
        let hasResolved = false;

        const cleanup = () => {
          if (hasResolved) return;
          hasResolved = true;
          try {
            if (player && typeof player.destroy === "function") {
              player.destroy();
            }
          } catch {
            // Ignore cleanup errors
          }
          if (container.parentNode) {
            container.parentNode.removeChild(container);
          }
        };

        const timer = globalThis.setTimeout(() => {
          cleanup();
          resolve(null);
        }, 4000);

        player = new YT.Player(divId, {
          videoId,
          playerVars: { autoplay: 0, controls: 0 },
          events: {
            onReady: (event: any) => {
              try {
                const duration = Math.round(
                  Number(event.target.getDuration() ?? 0),
                );
                clearTimeout(timer);
                cleanup();
                resolve(duration > 0 ? duration : null);
              } catch {
                clearTimeout(timer);
                cleanup();
                resolve(null);
              }
            },
            onError: () => {
              clearTimeout(timer);
              cleanup();
              resolve(null);
            },
          },
        });
      } catch {
        resolve(null);
      }
    })();
  });
};

const parseInputToSeconds = (value: string): number | null => {
  const trimmed = value.trim();
  if (!trimmed) return null;

  if (/^\d+(?::\d{1,2})+$/.test(trimmed)) {
    const parts = trimmed.split(":").map(Number);
    if (parts.some((p) => Number.isNaN(p))) return null;
    if (parts.length === 2) {
      return parts[0] * 60 + parts[1];
    }
    if (parts.length === 3) {
      return parts[0] * 3600 + parts[1] * 60 + parts[2];
    }
  }

  const secMatch = trimmed.match(/^(\d+(?:\.\d+)?)\s*(?:s|sec|seconds)$/i);
  if (secMatch) {
    const sec = Number(secMatch[1]);
    return Number.isFinite(sec) && sec >= 0 ? Math.round(sec) : null;
  }

  const minMatch = trimmed.match(/^(\d+(?:\.\d+)?)\s*(?:m|min|minutes)$/i);
  if (minMatch) {
    const min = Number(minMatch[1]);
    return Number.isFinite(min) && min >= 0 ? Math.round(min * 60) : null;
  }

  const num = Number(trimmed);
  if (Number.isFinite(num) && num >= 0) {
    if (Number.isInteger(num) && num > 30) {
      return num;
    }
    return Math.round(num * 60);
  }

  return null;
};

const formatTimeSpan = (seconds: number | null): string => {
  if (seconds === null || seconds < 0) return "";
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  if (mins === 0) return `${secs}s`;
  if (secs === 0) return `${mins}m`;
  return `${mins}m ${secs}s`;
};

const formatSecondsToInput = (seconds: number | null): string => {
  if (seconds === null || seconds < 0) return "";
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  if (secs === 0) return String(mins);
  return `${mins}:${String(secs).padStart(2, "0")}`;
};

const formatDurationDisplay = (seconds: number | null): string => {
  if (seconds === null || seconds < 0) return "-";
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  if (mins === 0) return `${secs}s`;
  if (secs === 0) return `${mins}m (${seconds}s)`;
  return `${mins}m ${secs}s (${seconds}s)`;
};

const getQuestionText = (question: QuestionRow | null | undefined) => {
  if (!question) return "";

  return (
    question.question_name ??
    question.question ??
    question.question_text ??
    question.question_title ??
    question.title ??
    question.name ??
    ""
  );
};

const getQuestionPreview = (
  question: QuestionRow | null | undefined,
  limit = 72,
) => {
  const normalized = getQuestionText(question).replace(/\s+/g, " ").trim();
  if (!normalized) return "Untitled Question";
  if (normalized.length <= limit) return normalized;
  return `${normalized.slice(0, limit).trimEnd()}...`;
};

const getQuestionLabel = (
  question: QuestionRow | null | undefined,
  questionOrderLookup: Map<string, number>,
) => {
  if (!question) return "Unlinked question";
  const order = questionOrderLookup.get(question.id) ?? "-";
  const preview = getQuestionPreview(question);
  if (preview !== "Untitled Question") return `Q${order} - ${preview}`;
  return `Q${order} - ${question.id.slice(0, 8)}`;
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

const buildQuestionOrderLookup = (questions: QuestionRow[]) => {
  const lookup = new Map<string, number>();
  const groupedByChapter = new Map<string, QuestionRow[]>();

  questions.forEach((question) => {
    const current = groupedByChapter.get(question.chapter_id) ?? [];
    current.push(question);
    groupedByChapter.set(question.chapter_id, current);
  });

  groupedByChapter.forEach((chapterQuestions) => {
    chapterQuestions
      .slice()
      .sort((first, second) =>
        (first.created_at ?? "").localeCompare(second.created_at ?? ""),
      )
      .forEach((question, index) => {
        lookup.set(question.id, index + 1);
      });
  });

  return lookup;
};

export default function VideoManager() {
  const [selectedStandard, setSelectedStandard] = useState<Standard>("10th");
  const [selectedSubjectId, setSelectedSubjectId] = useState("");
  const [selectedChapterId, setSelectedChapterId] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingVideoId, setEditingVideoId] = useState<string | null>(null);
  const [formMessage, setFormMessage] = useState("");
  const [subjects, setSubjects] = useState<SubjectRow[]>([]);
  const [chapters, setChapters] = useState<ChapterRow[]>([]);
  const [questions, setQuestions] = useState<QuestionRow[]>([]);
  const [videos, setVideos] = useState<VideoRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isFetchingDuration, setIsFetchingDuration] = useState(false);
  const [form, setForm] = useState<VideoForm>(
    getInitialForm([], [], [], "10th"),
  );
  const [dislikeInputs, setDislikeInputs] = useState<Record<string, string>>(
    {},
  );
  const [savingDislikeField, setSavingDislikeField] = useState<
    Record<string, boolean>
  >({});

  const chapterOrderLookup = useMemo(
    () => buildChapterOrderLookup(chapters),
    [chapters],
  );
  const questionOrderLookup = useMemo(
    () => buildQuestionOrderLookup(questions),
    [questions],
  );
  const questionLookup = useMemo(() => {
    const lookup = new Map<string, QuestionRow>();
    questions.forEach((question) => {
      lookup.set(question.id, question);
    });
    return lookup;
  }, [questions]);
  const formDurationSeconds = useMemo(
    () => parseInputToSeconds(form.durationMinutes),
    [form.durationMinutes],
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

  const enrichedVideos = useMemo(
    () =>
      videos.map((video) => ({
        ...video,
        questions: video.question_id
          ? (questionLookup.get(video.question_id) ?? null)
          : null,
      })),
    [questionLookup, videos],
  );

  const filteredVideos = useMemo(() => {
    const normalizedSearch = searchTerm.trim().toLowerCase();

    return enrichedVideos.filter((video) => {
      const question = video.questions;
      if (!question) return false;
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
        (video.video_url ?? "").toLowerCase().includes(normalizedSearch) ||
        (question.chapters?.name ?? "").toLowerCase().includes(normalizedSearch)
      );
    });
  }, [
    enrichedVideos,
    searchTerm,
    selectedChapterId,
    selectedStandard,
    selectedSubject,
  ]);

  const groupedVideos = useMemo(() => {
    const groups: Array<{
      chapterId: string;
      chapterName: string;
      videos: EnrichedVideoRow[];
    }> = [];

    filteredVideos.forEach((video) => {
      const chapterId = video.questions?.chapter_id ?? "";
      if (!chapterId) return;

      const existingGroup = groups.find(
        (group) => group.chapterId === chapterId,
      );
      if (existingGroup) {
        existingGroup.videos.push(video);
        return;
      }

      groups.push({
        chapterId,
        chapterName: video.questions?.chapters?.name ?? "Unknown Chapter",
        videos: [video],
      });
    });

    return groups;
  }, [filteredVideos]);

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
      return [];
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
    return normalizedRows;
  };

  const fetchVideos = async () => {
    const { data, error } = await supabase
      .from("videos")
      .select(
        "id, duration_seconds, question_id, video_url, dislike_count, created_at, updated_at",
      )
      .order("created_at", { ascending: true });

    if (error) {
      console.error("Supabase videos fetch error:", error);
      setFormMessage(error.message || "Unable to load videos.");
      return;
    }

    setVideos((data ?? []) as VideoRow[]);
  };

  useEffect(() => {
    const loadData = async () => {
      setIsLoading(true);
      const loadedSubjects = await fetchSubjects();
      const loadedChapters = await fetchChapters();
      const loadedQuestions = await fetchQuestions();
      await fetchVideos();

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
      setForm(
        getInitialForm(
          loadedSubjects,
          loadedChapters,
          loadedQuestions,
          selectedStandard,
        ),
      );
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

  useEffect(() => {
    const nextDislikeInputs: Record<string, string> = {};

    videos.forEach((video) => {
      nextDislikeInputs[video.id] = String(video.dislike_count ?? 0);
    });

    setDislikeInputs(nextDislikeInputs);
  }, [videos]);

  const openModal = () => {
    setEditingVideoId(null);
    setForm(getInitialForm(subjects, chapters, questions, selectedStandard));
    setFormMessage("");
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setEditingVideoId(null);
    setFormMessage("");
    setIsModalOpen(false);
  };

  const handleStandardChange = (standard: Standard) => {
    setSelectedStandard(standard);
    setSearchTerm("");
  };

  const handleFormChange = <K extends keyof VideoForm>(
    key: K,
    value: VideoForm[K],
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
      const nextChapterId = nextChapters[0]?.id ?? "";

      setForm({
        standard: nextStandard,
        subjectId: nextSubjectId,
        chapterId: nextChapterId,
        questionId: "",
        videoUrl: form.videoUrl,
        durationMinutes: form.durationMinutes,
      });
      return;
    }

    if (key === "subjectId") {
      const nextSubjectId = value as string;
      const nextChapters = chapters.filter(
        (chapter) => chapter.subject_id === nextSubjectId,
      );
      const nextChapterId = nextChapters[0]?.id ?? "";

      setForm((current) => ({
        ...current,
        subjectId: nextSubjectId,
        chapterId: nextChapterId,
        questionId: "",
      }));
      return;
    }

    if (key === "chapterId") {
      const nextChapterId = value as string;

      setForm((current) => ({
        ...current,
        chapterId: nextChapterId,
        questionId: "",
      }));
      return;
    }

    setForm((current) => ({ ...current, [key]: value }));
  };

  const fetchYouTubeDurationSeconds = async (videoUrl: string) => {
    const videoId = extractYouTubeVideoId(videoUrl);
    if (!videoId) return null;

    try {
      const iframeDuration = await fetchYouTubeDurationViaIframe(videoId);
      if (iframeDuration !== null && iframeDuration > 0) {
        return iframeDuration;
      }
    } catch {
      // Fallback if iframe player API fails
    }

    if (youtubeApiKey) {
      try {
        const response = await fetch(
          `https://www.googleapis.com/youtube/v3/videos?part=contentDetails&id=${encodeURIComponent(videoId)}&key=${encodeURIComponent(youtubeApiKey)}`,
        );

        const payload = (await response.json()) as YouTubeVideosApiResponse;

        if (response.ok) {
          const duration = payload.items?.[0]?.contentDetails?.duration ?? "";
          return parseYouTubeDurationToSeconds(duration);
        }
      } catch {
        return null;
      }
    }

    return null;
  };

  const syncDurationFromVideoUrl = async (
    videoUrl: string,
    showError = false,
  ) => {
    const trimmedVideoUrl = videoUrl.trim();
    if (!trimmedVideoUrl) return null;

    const videoId = extractYouTubeVideoId(trimmedVideoUrl);
    if (!videoId) return null;

    setIsFetchingDuration(true);

    try {
      const seconds = await fetchYouTubeDurationSeconds(trimmedVideoUrl);
      if (seconds === null) {
        if (showError) {
          setFormMessage("Unable to calculate YouTube duration from this URL.");
        }
        return null;
      }

      setForm((current) =>
        current.videoUrl.trim() === trimmedVideoUrl
          ? {
              ...current,
              durationMinutes: formatSecondsToInput(seconds),
            }
          : current,
      );

      return seconds;
    } catch (error) {
      if (showError) {
        setFormMessage(
          getErrorMessage(error, "Unable to fetch YouTube duration."),
        );
      }
      return null;
    } finally {
      setIsFetchingDuration(false);
    }
  };

  useEffect(() => {
    if (!isModalOpen) return;

    const trimmedVideoUrl = form.videoUrl.trim();
    if (!trimmedVideoUrl || !extractYouTubeVideoId(trimmedVideoUrl)) {
      return;
    }

    const timeoutId = globalThis.setTimeout(() => {
      void syncDurationFromVideoUrl(trimmedVideoUrl);
    }, 500);

    return () => globalThis.clearTimeout(timeoutId);
  }, [form.videoUrl, isModalOpen]);

  const handleSaveVideo = async () => {
    const trimmedVideoUrl = form.videoUrl.trim();
    const selectedQuestion =
      formQuestions.find((question) => question.id === form.questionId) ?? null;

    if (
      !form.subjectId ||
      !form.chapterId ||
      !form.questionId ||
      !trimmedVideoUrl
    ) {
      setFormMessage(
        "Please select subject, chapter, question, and enter the video URL.",
      );
      return;
    }

    if (!selectedQuestion) {
      setFormMessage(
        "Selected question could not be found in the chosen standard, subject, and chapter.",
      );
      return;
    }

    let durationSeconds = parseInputToSeconds(form.durationMinutes);

    if (durationSeconds === null && trimmedVideoUrl && youtubeApiKey) {
      const syncedDurationSeconds = await syncDurationFromVideoUrl(
        trimmedVideoUrl,
        false,
      );
      if (syncedDurationSeconds !== null) {
        durationSeconds = syncedDurationSeconds;
      }
    }

    if (form.durationMinutes.trim() && durationSeconds === null) {
      setFormMessage(
        "Duration must be a valid number or time format (e.g. 5.5 or 5:30).",
      );
      return;
    }

    const isDuplicate = enrichedVideos.some(
      (video) =>
        video.id !== editingVideoId &&
        video.question_id === selectedQuestion.id,
    );

    if (isDuplicate) {
      setFormMessage("This question already has a video.");
      return;
    }

    const confirmed = globalThis.confirm(
      editingVideoId
        ? "Do you want to save these video changes?"
        : "Do you want to add this video?",
    );

    if (!confirmed) {
      return;
    }

    setIsSubmitting(true);
    setFormMessage("");

    try {
      if (editingVideoId) {
        const { data, error } = await supabase
          .from("videos")
          .update({
            duration_seconds: durationSeconds,
            question_id: selectedQuestion.id,
            video_url: trimmedVideoUrl,
            updated_at: new Date().toISOString(),
          })
          .eq("id", editingVideoId)
          .select(
            "id, question_id, video_url, duration_seconds, dislike_count, created_at, updated_at",
          )
          .single();

        if (error) throw error;

        if (!data?.question_id || !data.video_url) {
          setFormMessage(
            "Video was sent to Supabase, but the database returned empty values.",
          );
          setIsSubmitting(false);
          return;
        }
      } else {
        const { data, error } = await supabase
          .from("videos")
          .insert({
            duration_seconds: durationSeconds,
            question_id: selectedQuestion.id,
            video_url: trimmedVideoUrl,
            dislike_count: 0,
          })
          .select(
            "id, question_id, video_url, duration_seconds, dislike_count, created_at, updated_at",
          )
          .single();

        if (error) throw error;

        if (!data?.question_id || !data.video_url) {
          setFormMessage(
            "Video was sent to Supabase, but the database returned empty values.",
          );
          setIsSubmitting(false);
          return;
        }
      }

      await fetchQuestions();
      await fetchVideos();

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
      closeModal();
    } catch (error) {
      const message = getErrorMessage(error, "Unable to save video.");
      console.error("Supabase videos save error:", error);
      setFormMessage(message);
      setIsSubmitting(false);
    }
  };

  const handleEditVideo = (videoId: string) => {
    const video = enrichedVideos.find((item) => item.id === videoId);
    const question = video?.questions;

    if (!video || !question) return;

    const confirmed = globalThis.confirm("Do you want to edit this video?");
    if (!confirmed) {
      return;
    }

    setForm({
      standard: mapDbStandardToUi(question.standard),
      subjectId: question.subject_id,
      chapterId: question.chapter_id,
      questionId: question.id,
      videoUrl: video.video_url ?? "",
      durationMinutes: formatSecondsToInput(video.duration_seconds),
    });
    setEditingVideoId(video.id);
    setFormMessage("");
    setIsModalOpen(true);
  };

  const handleDeleteVideo = async (videoId: string) => {
    const video = enrichedVideos.find((item) => item.id === videoId) ?? null;
    if (!video) return;

    const confirmed = globalThis.confirm("Do you want to delete this video?");
    if (!confirmed) {
      return;
    }

    const { error } = await supabase.from("videos").delete().eq("id", videoId);

    if (error) {
      console.error("Supabase videos delete error:", error);
      setFormMessage(error.message || "Unable to delete video.");
      return;
    }

    await fetchQuestions();
    await fetchVideos();
  };

  const updateVideoReactionCount = async (
    videoId: string,
    field: "dislike_count",
    value: number,
  ) => {
    setSavingDislikeField((current) => ({
      ...current,
      [videoId]: true,
    }));

    const { error } = await supabase
      .from("videos")
      .update({
        [field]: value,
        updated_at: new Date().toISOString(),
      })
      .eq("id", videoId);

    if (error) {
      throw error;
    }

    setVideos((current) =>
      current.map((video) =>
        video.id === videoId
          ? {
              ...video,
              [field]: value,
              updated_at: new Date().toISOString(),
            }
          : video,
      ),
    );

    setSavingDislikeField((current) => ({
      ...current,
      [videoId]: false,
    }));
  };

  const handleReactionInputChange = (
    videoId: string,
    field: "dislike_count",
    nextValue: string,
  ) => {
    const updateInputState = setDislikeInputs;
    updateInputState((current) => ({
      ...current,
      [videoId]: nextValue,
    }));

    if (!nextValue.trim()) return;

    const parsedValue = toIntegerOrNull(nextValue);
    if (parsedValue === null) return;

    void updateVideoReactionCount(videoId, field, parsedValue).catch(() => {
      const currentVideo = videos.find((video) => video.id === videoId);
      const fallbackValue = String(currentVideo?.dislike_count ?? 0);

      updateInputState((current) => ({
        ...current,
        [videoId]: fallbackValue,
      }));
    });
  };

  const handleReactionInputBlur = (videoId: string) => {
    const currentVideo = videos.find((video) => video.id === videoId);
    const fallbackValue = String(currentVideo?.dislike_count ?? 0);

    setDislikeInputs((current) => ({
      ...current,
      [videoId]: current[videoId]?.trim() ? current[videoId] : fallbackValue,
    }));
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
                  htmlFor="video-chapter-filter"
                  className="text-xs font-bold uppercase tracking-[0.35em] text-[#2d63ea]"
                >
                  Chapter
                </label>
                <div className="mt-4 max-w-xs">
                  <select
                    id="video-chapter-filter"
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
          <section className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-600">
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
                  {filteredVideos.length} Videos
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
                  placeholder="Search by question, id, chapter, or url..."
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
                Add Video
              </button>
            </div>
          </div>

          <div className="mt-6 overflow-hidden rounded-[1.6rem] border border-slate-100">
            <div className="max-h-[70vh] overflow-x-auto overflow-y-auto">
              <table className="min-w-[1000px] w-full border-collapse">
                <thead>
                  <tr className="bg-[#f8fbff] text-left text-xs font-bold uppercase tracking-[0.2em] text-slate-400">
                    <th className="sticky top-0 z-20 bg-[#f8fbff] px-4 py-4">
                      Q. No.
                    </th>
                    <th className="sticky top-0 z-20 bg-[#f8fbff] px-6 py-4">
                      Question
                    </th>
                    <th className="sticky top-0 z-20 bg-[#f8fbff] px-6 py-4">
                      URL
                    </th>
                    <th className="sticky top-0 z-20 w-[120px] bg-[#f8fbff] px-4 py-4 text-center">
                      Duration
                    </th>
                    <th className="sticky top-0 z-20 w-[100px] bg-[#f8fbff] px-4 py-4 text-center">
                      Dislikes
                    </th>
                    <th className="sticky top-0 z-20 w-[140px] bg-[#f8fbff] px-4 py-4">
                      Updated
                    </th>
                    <th className="sticky top-0 z-20 w-[110px] bg-[#f8fbff] px-3 py-4 text-center">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {isLoading ? (
                    <tr>
                      <td colSpan={7} className="px-6 py-14 text-center">
                        <p className="text-xl font-semibold text-slate-800">
                          Loading videos...
                        </p>
                        <p className="mt-2 text-sm text-slate-500">
                          Fetching video records from Supabase.
                        </p>
                      </td>
                    </tr>
                  ) : filteredVideos.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-6 py-14 text-center">
                        <p className="text-xl font-semibold text-slate-800">
                          No videos found.
                        </p>
                        <p className="mt-2 text-sm text-slate-500">
                          Add a question video link from the top button.
                        </p>
                      </td>
                    </tr>
                  ) : (
                    groupedVideos.map((group) => (
                      <Fragment key={group.chapterId}>
                        <tr className="border-t border-slate-100 bg-[#f8fbff]">
                          <td colSpan={7} className="px-4 py-4">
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
                                {group.videos.length} Videos
                              </span>
                            </div>
                          </td>
                        </tr>
                        {group.videos.map((video) => (
                          <tr
                            key={video.id}
                            className="border-t border-slate-100 bg-white text-sm text-slate-600 align-top"
                          >
                            <td className="px-4 py-4 align-top">
                              <span className="inline-flex min-w-10 justify-center rounded-xl bg-[#edf5ff] px-3 py-2 font-bold text-[#2d63ea]">
                                {questionOrderLookup.get(
                                  video.questions?.id ?? "",
                                ) ?? "-"}
                              </span>
                            </td>
                            <td className="min-w-[260px] max-w-[420px] px-6 py-4 align-top">
                              <p
                                className="min-w-[260px] max-w-[420px] overflow-hidden whitespace-normal break-normal leading-7 text-slate-700"
                                style={{
                                  display: "-webkit-box",
                                  WebkitBoxOrient: "vertical",
                                  WebkitLineClamp: 3,
                                }}
                              >
                                {getQuestionLabel(
                                  video.questions,
                                  questionOrderLookup,
                                )}
                              </p>
                            </td>
                            <td className="px-6 py-4 align-top">
                              <a
                                href={video.video_url ?? "#"}
                                target="_blank"
                                rel="noreferrer"
                                className="block max-w-[220px] truncate text-sm font-medium text-sky-700 underline decoration-sky-200 underline-offset-4"
                              >
                                {video.video_url ?? "No URL"}
                              </a>
                            </td>
                            <td className="px-4 py-4 align-top text-center font-medium text-slate-500">
                              {formatDurationDisplay(video.duration_seconds)}
                            </td>
                            <td className="px-4 py-4 align-top text-center">
                              <input
                                type="number"
                                min="0"
                                step="1"
                                value={
                                  dislikeInputs[video.id] ??
                                  String(video.dislike_count ?? 0)
                                }
                                disabled={savingDislikeField[video.id] === true}
                                onChange={(event) =>
                                  handleReactionInputChange(
                                    video.id,
                                    "dislike_count",
                                    event.target.value,
                                  )
                                }
                                onBlur={() => handleReactionInputBlur(video.id)}
                                className="mx-auto w-20 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-center font-medium text-slate-600 outline-none transition focus:border-sky-300 focus:bg-white disabled:cursor-not-allowed disabled:opacity-70"
                              />
                            </td>
                            <td className="px-4 py-4 align-top font-medium text-slate-500">
                              {formatTimestamp(
                                video.updated_at ?? video.created_at,
                              )}
                            </td>
                            <td className="px-3 py-4 align-top">
                              <div className="flex items-center justify-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleEditVideo(video.id)}
                                  className="flex h-10 w-10 items-center justify-center rounded-xl border border-sky-200 bg-sky-50 text-sky-600 transition hover:bg-sky-100"
                                  aria-label={`Edit video for ${getQuestionLabel(video.questions, questionOrderLookup)}`}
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
                                    void handleDeleteVideo(video.id)
                                  }
                                  className="flex h-10 w-10 items-center justify-center rounded-xl border border-rose-200 bg-rose-50 text-rose-500 transition hover:bg-rose-100"
                                  aria-label={`Delete video for ${getQuestionLabel(video.questions, questionOrderLookup)}`}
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
              aria-label="Close add video form"
              className="absolute right-5 top-5 flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-lg font-bold text-slate-500 transition hover:bg-rose-50 hover:text-rose-500"
            >
              x
            </button>

            <div className="overflow-y-auto p-6 sm:p-8">
              <div className="pr-12">
                <p className="text-xs font-bold uppercase tracking-[0.35em] text-[#2d63ea]">
                  {editingVideoId === null ? "Add Video" : "Edit Video"}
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
                    Question
                  </span>
                  <select
                    value={form.questionId}
                    onChange={(event) =>
                      handleFormChange("questionId", event.target.value)
                    }
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-base text-slate-700 outline-none transition focus:border-sky-300 focus:bg-white"
                  >
                    <option value="">
                      {formQuestions.length > 0
                        ? "Select question"
                        : "No questions available"}
                    </option>
                    {formQuestions.map((question) => (
                      <option key={question.id} value={question.id}>
                        {getQuestionLabel(question, questionOrderLookup)}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block md:col-span-2">
                  <span className="mb-2 block text-sm font-semibold text-slate-700">
                    Video Link
                  </span>
                  <input
                    type="url"
                    value={form.videoUrl}
                    onChange={(event) =>
                      handleFormChange("videoUrl", event.target.value)
                    }
                    placeholder="Paste video url"
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-base text-slate-700 outline-none transition focus:border-sky-300 focus:bg-white"
                  />
                  {youtubeApiKey ? (
                    <p className="mt-2 text-xs text-slate-500">
                      Paste a YouTube URL and the duration will be calculated in
                      minutes automatically.
                    </p>
                  ) : (
                    <p className="mt-2 text-xs text-amber-600">
                      Add `VITE_YOUTUBE_API_KEY` to your env file to auto-fill
                      duration in minutes from YouTube.
                    </p>
                  )}
                </label>

                <label className="block">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-sm font-semibold text-slate-700">
                      Duration (Minutes or MM:SS)
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void syncDurationFromVideoUrl(form.videoUrl, true)
                      }
                      disabled={isFetchingDuration || !form.videoUrl.trim()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-sky-50 px-2.5 py-1 text-xs font-semibold text-[#2d63ea] transition hover:bg-sky-100 disabled:opacity-50"
                    >
                      <svg
                        className="h-3.5 w-3.5"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <path
                          d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                      {isFetchingDuration ? "Fetching..." : "Auto Fetch"}
                    </button>
                  </div>
                  <input
                    type="text"
                    value={form.durationMinutes}
                    onChange={(event) =>
                      handleFormChange("durationMinutes", event.target.value)
                    }
                    placeholder="e.g. 5.5 or 5:30"
                    disabled={isFetchingDuration}
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-base text-slate-700 outline-none transition focus:border-sky-300 focus:bg-white disabled:opacity-60"
                  />
                  {isFetchingDuration ? (
                    <p className="mt-2 text-xs text-sky-600">
                      Fetching YouTube duration...
                    </p>
                  ) : (
                    <p className="mt-2 text-xs text-slate-500">
                      {formDurationSeconds !== null
                        ? `Will store ${formDurationSeconds} seconds (${formatTimeSpan(formDurationSeconds)}) in database.`
                        : "Auto-fetches on paste, or enter manually."}
                    </p>
                  )}
                </label>
              </div>
            </div>

            <div className="px-6 py-4 sm:px-8">
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => void handleSaveVideo()}
                  disabled={isSubmitting}
                  className="rounded-2xl bg-gradient-to-r from-[#2d63ea] to-[#3da2ff] px-8 py-3 text-base font-semibold text-white shadow-[0_16px_40px_rgba(45,99,234,0.28)] transition hover:translate-y-[-1px] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isSubmitting
                    ? "Saving..."
                    : editingVideoId === null
                      ? "Add Video"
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

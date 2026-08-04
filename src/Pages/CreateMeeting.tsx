import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../lib/supabaseClient";

/** Rows map to `public.sessions`. Apply `supabase/migrations/20260411120000_create_session.sql` in the Supabase SQL editor (or `supabase db push`) before using this page. */
type SessionRow = {
  id: string;
  title: string | null;
  instructor_name: string | null;
  session_date: string | null;
  start_time: string | null;
  seat_limited: number | null;
  thumbnail_url: string | null;
  meeting_url?: string | null;
  recorded_url?: string | null;
  recording_url?: string | null;
  recordingUrl?: string | null;
  recording_link?: string | null;
  status: string | null;
};

type SessionWriteRow = {
  id: string;
  title: string | null;
  instructor_name: string | null;
  session_date: string | null;
  start_time: string | null;
  seat_limited: number | null;
  thumbnail_url: string | null;
  meeting_url?: string | null;
  recorded_url?: string | null;
  recording_url?: string | null;
  status: MeetingStatus;
};

const SESSION_TABLE_CANDIDATES = ["sessions", "session"] as const;
const DEFAULT_SESSION_TABLE = SESSION_TABLE_CANDIDATES[0];
const OPTIONAL_SESSION_WRITE_COLUMNS: Array<keyof SessionWriteRow> = [
  "session_date",
  "start_time",
  "seat_limited",
  "thumbnail_url",
  "meeting_url",
  "recorded_url",
  "recording_url",
];

type MeetingStatus = "not started" | "on live" | "finished";

const MEETING_STATUS_OPTIONS: MeetingStatus[] = [
  "not started",
  "on live",
  "finished",
];

const STATUS_FILTER_OPTIONS = ["all", ...MEETING_STATUS_OPTIONS] as const;

type MeetingStatusFilter = (typeof STATUS_FILTER_OPTIONS)[number];

type MeetingRecord = {
  id: string;
  title: string;
  host: string;
  thumbnailUrl: string;
  startDate: string;
  startTime: string;
  durationMinutes: number;
  seatLimit: number;
  recordingStatus: "not-started" | "recording" | "completed";
  recordingUrl: string;
  recordedUrl: string;
  recordingNotes: string;
  liveStreamEnabled: boolean;
  liveStreamUrl: string;
  liveStartedAt: string | null;
  liveComments: Array<{
    id: string;
    userName: string;
    message: string;
    createdAt: string;
  }>;
  status: MeetingStatus;
  createdAt: string;
  publishedAt: string | null;
};

type MeetingFormState = {
  title: string;
  host: string;
  thumbnailUrl: string;
  recordingUrl: string;
  recordedUrl: string;
  startDate: string;
  startTime: string;
  startTimePeriod: "AM" | "PM";
  durationMinutes: string;
  seatLimit: string;
  status: MeetingStatus | "";
};

function normalizeMeetingStatus(value: string | null | undefined): MeetingStatus {
  const normalized = value?.trim().toLowerCase();
  if (
    normalized === "on live" ||
    normalized === "live" ||
    normalized === "starting" ||
    normalized === "active"
  ) {
    return "on live";
  }
  if (normalized === "finished" || normalized === "past") return "finished";
  return "not started";
}

function normalizeSessionDate(value: string | null | undefined): string {
  if (!value) return "";
  const raw = String(value).trim();
  if (raw.length >= 10 && raw[4] === "-") return raw.slice(0, 10);
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toISOString().slice(0, 10);
}

function normalizeSessionTime(value: string | null | undefined): string {
  if (!value) return "";
  const raw = String(value).trim();
  const match = raw.match(/^(\d{1,2}):(\d{2})/);
  if (match) {
    const [, hoursText, minutesText] = match;
    const hours = Number(hoursText);
    const minutes = Number(minutesText);
    if (
      Number.isInteger(hours) &&
      Number.isInteger(minutes) &&
      hours >= 0 &&
      hours <= 23 &&
      minutes >= 0 &&
      minutes <= 59
    ) {
      return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
    }
  }

  const parsed = new Date(raw);
  if (!Number.isNaN(parsed.getTime())) {
    const hours = String(parsed.getHours()).padStart(2, "0");
    const minutes = String(parsed.getMinutes()).padStart(2, "0");
    return `${hours}:${minutes}`;
  }

  return "";
}

function normalizeTimeForForm(value: string): string {
  const match = value.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return "";
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (
    !Number.isInteger(hours) ||
    !Number.isInteger(minutes) ||
    hours < 0 ||
    hours > 23 ||
    minutes < 0 ||
    minutes > 59
  ) {
    return "";
  }
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

function getTimePeriodFrom24Hour(value: string): "AM" | "PM" {
  const normalized = normalizeTimeForForm(value);
  if (!normalized) return "AM";
  const hours = Number(normalized.split(":")[0]);
  return hours >= 12 ? "PM" : "AM";
}

function applyTimePeriod(value: string, period: "AM" | "PM"): string {
  const normalized = normalizeTimeForForm(value);
  if (!normalized) return "";

  const [hoursText, minutesText] = normalized.split(":");
  let hours = Number(hoursText);
  const isCurrentlyPm = hours >= 12;

  if (period === "PM" && !isCurrentlyPm) {
    hours = hours === 0 ? 12 : hours + 12;
  }

  if (period === "AM" && isCurrentlyPm) {
    hours = hours === 12 ? 0 : hours - 12;
  }

  return `${String(hours).padStart(2, "0")}:${minutesText}`;
}

function sessionPayloadFromMeeting(
  meeting: MeetingRecord,
): SessionWriteRow {
  const payload: SessionWriteRow = {
    id: meeting.id,
    title: meeting.title,
    instructor_name: meeting.host.trim() || null,
    session_date: meeting.startDate || null,
    start_time: normalizeTimeForForm(meeting.startTime) || null,
    seat_limited: Number.isFinite(meeting.seatLimit) ? meeting.seatLimit : null,
    thumbnail_url: meeting.thumbnailUrl.trim() || null,
    status: meeting.status,
  };

  payload.meeting_url =
    (meeting.recordingUrl || meeting.liveStreamUrl || "").trim() || null;
  payload.recorded_url =
    meeting.status === "finished" ? meeting.recordedUrl.trim() || null : null;

  return payload;
}

function fallbackPayloadWithoutMissingColumns(
  payload: SessionWriteRow,
  errorMessage: string,
) {
  const normalizedMessage = errorMessage.toLowerCase();
  if (!normalizedMessage.includes("could not find")) return null;

  const hasKnownMissingOptionalColumn = OPTIONAL_SESSION_WRITE_COLUMNS.some((column) =>
    normalizedMessage.includes(String(column).toLowerCase()),
  );
  if (!hasKnownMissingOptionalColumn) return null;

  const fallbackPayload: Partial<SessionWriteRow> = { ...payload };
  OPTIONAL_SESSION_WRITE_COLUMNS.forEach((column) => {
    delete fallbackPayload[column];
  });
  return fallbackPayload;
}

function sessionRowToMeetingRecord(row: SessionRow): MeetingRecord {
  const startDate = normalizeSessionDate(row.session_date);
  const startTime = normalizeSessionTime(row.start_time);
  const recordingValue =
    row.meeting_url?.trim() ||
    row.recording_url?.trim() ||
    row.recordingUrl?.trim() ||
    row.recording_link?.trim() ||
    "";
  const recordedValue = row.recorded_url?.trim() || "";

  return {
    id: row.id,
    title: row.title?.trim() || "Untitled session",
    host: row.instructor_name?.trim() || "",
    thumbnailUrl: row.thumbnail_url?.trim() ?? "",
    startDate,
    startTime,
    durationMinutes: 60,
    seatLimit: row.seat_limited ?? 50,
    recordingStatus: recordingValue ? "completed" : "not-started",
    recordingUrl: recordingValue,
    recordedUrl: recordedValue,
    recordingNotes: "",
    liveStreamEnabled: false,
    liveStreamUrl: "",
    liveStartedAt: null,
    liveComments: [],
    status: normalizeMeetingStatus(row.status),
    createdAt: new Date().toISOString(),
    publishedAt: null,
  };
}

function normalizeLoadedMeetingStatus(meeting: MeetingRecord): MeetingRecord {
  if (meeting.status === "on live" && isMeetingFinished(meeting)) {
    return { ...meeting, status: "finished" };
  }
  return meeting;
}

function isMissingSessionTableError(error: { code?: string; message?: string } | null) {
  if (!error) return false;
  if (error.code === "42P01") return true;

  const message = error.message?.toLowerCase() ?? "";
  return (
    message.includes("could not find the table") ||
    message.includes("relation") && message.includes("does not exist")
  );
}

const newFormState = (): MeetingFormState => ({
  title: "",
  host: "",
  thumbnailUrl: "",
  recordingUrl: "",
  recordedUrl: "",
  startDate: "",
  startTime: "",
  startTimePeriod: "AM",
  durationMinutes: "60",
  seatLimit: "",
  status: "",
});

const getMeetingDate = (meeting: Pick<MeetingRecord, "startDate" | "startTime">) =>
  new Date(`${meeting.startDate}T${meeting.startTime}`);

const isMeetingFinished = (
  meeting: Pick<MeetingRecord, "startDate" | "startTime" | "durationMinutes">,
) => {
  const sessionStart = getMeetingDate(meeting);
  if (Number.isNaN(sessionStart.getTime())) return false;

  const sessionEnd = new Date(
    sessionStart.getTime() + meeting.durationMinutes * 60 * 1000,
  );

  return sessionEnd.getTime() <= Date.now();
};

const formatSessionTime = (
  meeting: Pick<MeetingRecord, "startDate" | "startTime">,
) => {
  const sessionStart = getMeetingDate(meeting);
  if (Number.isNaN(sessionStart.getTime())) {
    return `${meeting.startDate} ${meeting.startTime}`;
  }

  return sessionStart.toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });
};

const getMeetingBadgeClasses = (status: MeetingStatus) => {
  if (status === "on live") return "bg-emerald-100 text-emerald-700";
  if (status === "finished") return "bg-slate-200 text-slate-700";
  return "bg-amber-100 text-amber-700";
};

const formatMeetingStatusLabel = (status: MeetingStatusFilter) => {
  if (status === "all") return "All";
  if (status === "not started") return "Not started";
  if (status === "on live") return "On live";
  return "Finished";
};

const getRecordingBadgeClasses = (
  status: MeetingRecord["recordingStatus"],
) => {
  if (status === "completed") return "bg-emerald-100 text-emerald-700";
  if (status === "recording") return "bg-rose-100 text-rose-700";
  return "bg-slate-200 text-slate-700";
};

const getRecordingLabel = (status: MeetingRecord["recordingStatus"]) => {
  if (status === "completed") return "Finished";
  if (status === "recording") return "On live";
  return "Not started";
};

const formatElapsedTime = (startedAt: string | null, nowMs: number) => {
  if (!startedAt) return "00:00:00";

  const startedMs = new Date(startedAt).getTime();
  if (Number.isNaN(startedMs)) return "00:00:00";

  const elapsedSeconds = Math.max(0, Math.floor((nowMs - startedMs) / 1000));
  const hours = String(Math.floor(elapsedSeconds / 3600)).padStart(2, "0");
  const minutes = String(Math.floor((elapsedSeconds % 3600) / 60)).padStart(2, "0");
  const seconds = String(elapsedSeconds % 60).padStart(2, "0");

  return `${hours}:${minutes}:${seconds}`;
};

export default function CreateMeeting() {
  const [meetings, setMeetings] = useState<MeetingRecord[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [sessionsError, setSessionsError] = useState<string | null>(null);
  const [persistError, setPersistError] = useState<string | null>(null);
  const [sessionTableName, setSessionTableName] =
    useState<(typeof SESSION_TABLE_CANDIDATES)[number]>(DEFAULT_SESSION_TABLE);
  const [formState, setFormState] = useState<MeetingFormState>(newFormState);
  const [selectedStatusFilter, setSelectedStatusFilter] =
    useState<MeetingStatusFilter>("all");
  const [selectedMeetingId, setSelectedMeetingId] = useState<string>("");
  const [editingMeetingId, setEditingMeetingId] = useState<string | null>(null);
  const [liveViewerName, setLiveViewerName] = useState<string>("Student User");
  const [liveCommentText, setLiveCommentText] = useState<string>("");
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [cameraMeetingId, setCameraMeetingId] = useState<string>("");
  const [cameraError] = useState<string>("");
  const [liveNowMs, setLiveNowMs] = useState<number>(0);
  const cameraVideoRef = useRef<HTMLVideoElement | null>(null);

  const persistSessionRow = async (meeting: MeetingRecord) => {
    setPersistError(null);
    const payload = sessionPayloadFromMeeting(meeting);
    const { id, ...updateFields } = payload;

    console.log("[CreateMeeting] Persisting session row:", { id, table: sessionTableName, payload });

    // 1. Try UPDATE first (for existing rows)
    const { data: updateData, error: updateError } = await supabase
      .from(sessionTableName)
      .update(updateFields)
      .eq("id", id)
      .select();

    console.log("[CreateMeeting] Update result:", { updateData, updateError });

    if (!updateError && updateData && updateData.length > 0) {
      console.log("[CreateMeeting] Update succeeded, rows affected:", updateData.length);
      return;
    }

    if (updateError) {
      console.warn("[CreateMeeting] Update error:", updateError.message);
      // If the error is about a missing column, try the fallback payload
      const message = updateError.message?.toLowerCase() ?? "";
      const missingColumnFallbackPayload = fallbackPayloadWithoutMissingColumns(
        payload,
        message,
      );
      if (missingColumnFallbackPayload) {
        const { id: fbId, ...fbUpdateFields } = missingColumnFallbackPayload as SessionWriteRow;
        const { data: fbData, error: fbError } = await supabase
          .from(sessionTableName)
          .update(fbUpdateFields)
          .eq("id", fbId)
          .select();
        if (!fbError && fbData && fbData.length > 0) return;
        if (fbError) {
          setPersistError(fbError.message);
          return;
        }
      }
    }

    // 2. No rows updated — row doesn't exist yet, INSERT it
    console.log("[CreateMeeting] No rows updated, attempting INSERT...");
    const { data: insertData, error: insertError } = await supabase
      .from(sessionTableName)
      .insert(payload)
      .select();

    console.log("[CreateMeeting] Insert result:", { insertData, insertError });

    if (!insertError) {
      console.log("[CreateMeeting] Insert succeeded");
      return;
    }

    // Handle missing column fallback for insert
    const insertMessage = insertError.message?.toLowerCase() ?? "";
    const missingColumnFallback = fallbackPayloadWithoutMissingColumns(
      payload,
      insertMessage,
    );

    if (missingColumnFallback) {
      const { error: fbInsertError } = await supabase
        .from(sessionTableName)
        .insert(missingColumnFallback)
        .select();
      if (!fbInsertError) return;
      setPersistError(fbInsertError.message);
      return;
    }

    // Handle invalid start_time fallback
    const invalidStartTime =
      insertMessage.includes("start_time") &&
      (insertMessage.includes("invalid input syntax") ||
        insertMessage.includes("date/time field value out of range"));

    if (invalidStartTime && payload.start_time !== meeting.startTime) {
      const fallbackPayload = { ...payload, start_time: meeting.startTime || null };
      const { error: fbError } = await supabase
        .from(sessionTableName)
        .insert(fallbackPayload)
        .select();
      if (!fbError) return;
      setPersistError(fbError.message);
      return;
    }

    setPersistError(insertError.message);
  };

  const deleteSessionRow = async (meetingId: string) => {
    setPersistError(null);
    const { error } = await supabase
      .from(sessionTableName)
      .delete()
      .eq("id", meetingId);
    if (error) setPersistError(error.message);
  };

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      setSessionsLoading(true);
      setSessionsError(null);

      if (cancelled) return;

      let loaded = false;
      let lastError: { code?: string; message?: string } | null = null;

      for (const candidateTable of SESSION_TABLE_CANDIDATES) {
        const { data, error } = await supabase.from(candidateTable).select("*");

        if (cancelled) return;

        if (!error) {
          const sessionRows = (data ?? []) as SessionRow[];
          const loadedMeetings = sessionRows.map(sessionRowToMeetingRecord);
          const normalizedMeetings = loadedMeetings.map(normalizeLoadedMeetingStatus);

          setSessionTableName(candidateTable);
          setMeetings(normalizedMeetings);

          // Normalize legacy DB status values (e.g. `starting`) into canonical values.
          for (let index = 0; index < normalizedMeetings.length; index += 1) {
            const meeting = normalizedMeetings[index];
            const sourceStatus = sessionRows[index]?.status?.trim() ?? "";
            if (sourceStatus === meeting.status) continue;

            const payload = sessionPayloadFromMeeting(meeting);
            const { id, ...updateFields } = payload;
            const { error: normalizeError } = await supabase
              .from(candidateTable)
              .update(updateFields)
              .eq("id", id);
            if (normalizeError) {
              setPersistError(normalizeError.message);
              break;
            }
          }

          loaded = true;
          break;
        }

        lastError = error;

        if (!isMissingSessionTableError(error)) {
          setSessionTableName(candidateTable);
          setSessionsError(error.message);
          setMeetings([]);
          setSessionsLoading(false);
          return;
        }
      }

      if (!loaded) {
        const baseMessage =
          lastError?.message ??
          "Supabase could not find a session table in the public schema.";

        setSessionTableName(DEFAULT_SESSION_TABLE);
        setSessionsError(
          `${baseMessage} Run supabase/migrations/20260411120000_create_session.sql in your Supabase SQL editor, then refresh this page.`,
        );
        setMeetings([]);
      }

      setSessionsLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!cameraVideoRef.current) return;
    cameraVideoRef.current.srcObject = cameraStream;
  }, [cameraStream, cameraMeetingId]);

  useEffect(() => {
    return () => {
      cameraStream?.getTracks().forEach((track) => track.stop());
    };
  }, [cameraStream]);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      setLiveNowMs(Date.now());
    }, 0);

    const intervalId = window.setInterval(() => {
      setLiveNowMs(Date.now());
    }, 1000);

    return () => {
      window.clearTimeout(timeoutId);
      window.clearInterval(intervalId);
    };
  }, []);

  const sortedMeetings = useMemo(
    () =>
      [...meetings].sort((first, second) => {
        const firstTime = getMeetingDate(first).getTime();
        const secondTime = getMeetingDate(second).getTime();
        return secondTime - firstTime;
      }),
    [meetings],
  );

  const upcomingMeetings = sortedMeetings.filter(
    (meeting) => meeting.status === "not started",
  );
  const startingMeetings = sortedMeetings.filter(
    (meeting) => meeting.status === "on live",
  );
  const finishedMeetings = sortedMeetings.filter(
    (meeting) => meeting.status === "finished",
  );
  const filteredMeetings = sortedMeetings.filter((meeting) =>
    selectedStatusFilter === "all"
      ? true
      : meeting.status === selectedStatusFilter,
  );

  const selectedMeeting =
    meetings.find((meeting) => meeting.id === selectedMeetingId) ?? null;

  const canSaveMeeting =
    formState.title.trim() &&
    formState.host.trim() &&
    formState.startDate &&
    formState.startTime &&
    formState.status &&
    Number(formState.seatLimit) > 0 &&
    (formState.status !== "finished" || formState.recordedUrl.trim().length > 0);

  const resetForm = () => {
    setFormState(newFormState());
    setEditingMeetingId(null);
  };

  const stopCameraPreview = (meetingId?: string) => {
    if (meetingId && cameraMeetingId && cameraMeetingId !== meetingId) return;
    cameraStream?.getTracks().forEach((track) => track.stop());
    setCameraStream(null);
    setCameraMeetingId("");
  };

  const saveMeeting = () => {
    if (!canSaveMeeting) return;

    const existingMeeting = meetings.find((meeting) => meeting.id === editingMeetingId);

    const nextMeeting: MeetingRecord = {
      id: editingMeetingId ?? crypto.randomUUID(),
      title: formState.title.trim(),
      host: formState.host.trim(),
      thumbnailUrl: formState.thumbnailUrl.trim(),
      startDate: formState.startDate,
      startTime: applyTimePeriod(formState.startTime, formState.startTimePeriod),
      durationMinutes: Number(formState.durationMinutes) > 0 ? Number(formState.durationMinutes) : 60,
      seatLimit: Number(formState.seatLimit),
      recordingStatus: existingMeeting?.recordingStatus ?? "not-started",
      recordingUrl:
        formState.recordingUrl.trim() ||
        existingMeeting?.recordingUrl ||
        "",
      recordedUrl:
        formState.status === "finished"
          ? formState.recordedUrl.trim() || existingMeeting?.recordedUrl || ""
          : "",
      recordingNotes: existingMeeting?.recordingNotes ?? "",
      liveStreamEnabled:
        existingMeeting?.liveStreamEnabled ?? false,
      liveStreamUrl: existingMeeting?.liveStreamUrl ?? "",
      liveStartedAt: existingMeeting?.liveStartedAt ?? null,
      liveComments: existingMeeting?.liveComments ?? [],
      status: formState.status || "not started",
      createdAt: existingMeeting?.createdAt ?? new Date().toISOString(),
      publishedAt:
        formState.status === "not started"
          ? null
          : existingMeeting?.publishedAt ?? new Date().toISOString(),
    };

    setMeetings((current) => {
      const exists = current.some((meeting) => meeting.id === nextMeeting.id);
      if (exists) {
        return current.map((meeting) =>
          meeting.id === nextMeeting.id ? nextMeeting : meeting,
        );
      }

      return [nextMeeting, ...current];
    });

    void persistSessionRow(nextMeeting);

    setSelectedMeetingId(nextMeeting.id);
    resetForm();
  };

  const startEditMeeting = (meeting: MeetingRecord) => {
    const now = new Date();
    const fallbackDate = now.toISOString().slice(0, 10);
    const fallbackTime = `${String(now.getHours()).padStart(2, "0")}:${String(
      now.getMinutes(),
    ).padStart(2, "0")}`;
    const normalizedStartTime = normalizeTimeForForm(meeting.startTime) || fallbackTime;
    setEditingMeetingId(meeting.id);
    setSelectedMeetingId(meeting.id);
    setFormState({
      title: meeting.title,
      host: meeting.host,
      thumbnailUrl: meeting.thumbnailUrl,
      recordingUrl: meeting.recordingUrl,
      recordedUrl: meeting.recordedUrl,
      startDate: meeting.startDate || fallbackDate,
      startTime: normalizedStartTime,
      startTimePeriod: getTimePeriodFrom24Hour(normalizedStartTime),
      durationMinutes: String(meeting.durationMinutes),
      seatLimit: String(meeting.seatLimit),
      status: meeting.status,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const publishSelectedMeeting = () => {
    if (!selectedMeeting) {
      window.alert("Select a meeting first.");
      return;
    }

    if (isMeetingFinished(selectedMeeting)) {
      const confirmed = window.confirm(
        "This meeting session is already finished. Move it to finished sessions and save?",
      );
      if (!confirmed) return;

      setMeetings((current) =>
        current.map((meeting) => {
          if (meeting.id !== selectedMeeting.id) return meeting;
          const updatedMeeting = {
            ...meeting,
            status: "finished" as const,
            publishedAt: new Date().toISOString(),
          };
          void persistSessionRow(updatedMeeting);
          return updatedMeeting;
        }),
      );
      return;
    }

    setMeetings((current) =>
      current.map((meeting) => {
        if (meeting.id !== selectedMeeting.id) return meeting;
        const updatedMeeting = {
          ...meeting,
          status: "on live" as const,
          publishedAt: new Date().toISOString(),
        };
        void persistSessionRow(updatedMeeting);
        return updatedMeeting;
      }),
    );
  };

  const deleteMeeting = (meetingId: string) => {
    const confirmed = window.confirm("Do you want to delete this meeting?");
    if (!confirmed) return;

    stopCameraPreview(meetingId);

    setMeetings((current) => current.filter((meeting) => meeting.id !== meetingId));
    setSelectedMeetingId((current) => (current === meetingId ? "" : current));
    setEditingMeetingId((current) => (current === meetingId ? null : current));
    void deleteSessionRow(meetingId);
  };

  const addLiveComment = (meetingId: string) => {
    const message = liveCommentText.trim();
    const userName = liveViewerName.trim() || "Student User";
    if (!message) return;

    setMeetings((current) =>
      current.map((meeting) =>
        meeting.id === meetingId
          ? {
              ...meeting,
              liveComments: [
                ...meeting.liveComments,
                {
                  id: crypto.randomUUID(),
                  userName,
                  message,
                  createdAt: new Date().toISOString(),
                },
              ],
            }
          : meeting,
      ),
    );
    setLiveCommentText("");
  };

  return (
    <>
      <header className="rounded-[2rem] border border-slate-200 bg-gradient-to-r from-white via-sky-50 to-cyan-50 p-6 shadow-[0_24px_70px_rgba(15,23,42,0.06)] lg:p-8">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.35em] text-sky-600">
              Meeting Manager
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
                    d="M8 4v3M16 4v3M4 10h16M6 7h12a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Zm3 7h6M9 17h3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>
              <div>
                <h2 className="text-3xl font-bold text-slate-900">
                  Create And Publish Meetings
                </h2>
                <p className="mt-2 max-w-3xl text-sm text-slate-600">
                  Enter meeting details, set limited seats, choose the session start
                  time, assign a status, publish the selected meeting, and keep
                  not started, on live, and finished sessions synced with Supabase.
                </p>
              </div>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white px-4 py-4">
              <p className="text-xs uppercase tracking-[0.28em] text-slate-400">Not started</p>
              <p className="mt-2 text-2xl font-bold text-slate-900">{upcomingMeetings.length}</p>
            </div>
            <div className="rounded-2xl border border-emerald-200 bg-white px-4 py-4">
              <p className="text-xs uppercase tracking-[0.28em] text-slate-400">On live</p>
              <p className="mt-2 text-2xl font-bold text-slate-900">{startingMeetings.length}</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white px-4 py-4">
              <p className="text-xs uppercase tracking-[0.28em] text-slate-400">Finished</p>
              <p className="mt-2 text-2xl font-bold text-slate-900">{finishedMeetings.length}</p>
            </div>
          </div>
        </div>
      </header>

      {sessionsError ? (
        <div
          className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
          role="alert"
        >
          Could not load sessions from Supabase: {sessionsError}. Ensure the{" "}
          <code className="rounded bg-white/80 px-1">{DEFAULT_SESSION_TABLE}</code> table
          exists and RLS policies allow{" "}
          <code className="rounded bg-white/80 px-1">select</code>.
        </div>
      ) : null}

      {persistError ? (
        <div
          className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
          role="alert"
        >
          Session save failed: {persistError}
        </div>
      ) : null}

      {sessionsLoading ? (
        <p className="mt-4 text-sm text-slate-500">Loading sessions from database...</p>
      ) : null}

      <section className="mt-6 grid gap-6 xl:grid-cols-[1.15fr_0.85fr]">
        <article className="rounded-3xl border border-slate-200 bg-white p-6 shadow-[0_18px_40px_rgba(15,23,42,0.05)]">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-xl font-semibold text-slate-900">
                {editingMeetingId ? "Edit Meeting" : "Create Meeting"}
              </h3>
              <p className="mt-1 text-sm text-slate-500">
                Add one meeting row here with the details needed before publishing.
              </p>
            </div>
            <span className="rounded-full bg-sky-100 px-3 py-1 text-xs font-semibold uppercase tracking-[0.2em] text-sky-700">
              Seat limited
            </span>
          </div>

          <div className="mt-6 grid gap-5 md:grid-cols-2">
            <label className="block">
              <span className="text-sm font-semibold text-slate-700">Meeting title</span>
              <input
                type="text"
                value={formState.title}
                onChange={(event) =>
                  setFormState((current) => ({ ...current, title: event.target.value }))
                }
                placeholder="Weekly admin meeting"
                className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-800 outline-none transition focus:border-sky-300 focus:bg-white"
              />
            </label>

            <label className="block">
              <span className="text-sm font-semibold text-slate-700">Instructor name</span>
              <input
                type="text"
                value={formState.host}
                onChange={(event) =>
                  setFormState((current) => ({ ...current, host: event.target.value }))
                }
                placeholder="Instructor or host name"
                className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-800 outline-none transition focus:border-sky-300 focus:bg-white"
              />
            </label>

            <label className="block">
              <span className="text-sm font-semibold text-slate-700">Seat limit</span>
              <input
                type="number"
                min="1"
                value={formState.seatLimit}
                onChange={(event) =>
                  setFormState((current) => ({
                    ...current,
                    seatLimit: event.target.value,
                  }))
                }
                className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-800 outline-none transition focus:border-sky-300 focus:bg-white"
              />
            </label>

            <label className="block">
              <span className="text-sm font-semibold text-slate-700">Session date</span>
              <input
                type="date"
                value={formState.startDate}
                onChange={(event) =>
                  setFormState((current) => ({ ...current, startDate: event.target.value }))
                }
                className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-800 outline-none transition focus:border-sky-300 focus:bg-white"
              />
            </label>

            <label className="block">
              <span className="text-sm font-semibold text-slate-700">Session start time</span>
              <input
                type="time"
                value={formState.startTime}
                onChange={(event) => {
                  const normalizedTime = normalizeTimeForForm(event.target.value);
                  setFormState((current) => ({
                    ...current,
                    startTime: normalizedTime,
                    startTimePeriod: getTimePeriodFrom24Hour(normalizedTime),
                  }));
                }}
                className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-800 outline-none transition focus:border-sky-300 focus:bg-white"
              />
            </label>

            <label className="block">
              <span className="text-sm font-semibold text-slate-700">Time period</span>
              <select
                value={formState.startTimePeriod}
                onChange={(event) =>
                  setFormState((current) => ({
                    ...current,
                    startTimePeriod: event.target.value === "PM" ? "PM" : "AM",
                    startTime: applyTimePeriod(
                      current.startTime,
                      event.target.value === "PM" ? "PM" : "AM",
                    ),
                  }))
                }
                className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-800 outline-none transition focus:border-sky-300 focus:bg-white"
              >
                <option value="AM">AM</option>
                <option value="PM">PM</option>
              </select>
            </label>

            <label className="block">
              <span className="text-sm font-semibold text-slate-700">Status</span>
              <select
                value={formState.status}
                onChange={(event) =>
                  setFormState((current) => ({
                    ...current,
                    status: event.target.value
                      ? normalizeMeetingStatus(event.target.value)
                      : "",
                    recordedUrl:
                      event.target.value && normalizeMeetingStatus(event.target.value) === "finished"
                        ? current.recordedUrl
                        : "",
                  }))
                }
                className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-800 outline-none transition focus:border-sky-300 focus:bg-white"
              >
                <option value="">Select status</option>
                {MEETING_STATUS_OPTIONS.map((status) => (
                  <option key={status} value={status}>
                    {formatMeetingStatusLabel(status)}
                  </option>
                ))}
              </select>
            </label>

            <label className="block md:col-span-2">
              <span className="text-sm font-semibold text-slate-700">Thumbnail URL</span>
              <input
                type="url"
                value={formState.thumbnailUrl}
                onChange={(event) =>
                  setFormState((current) => ({
                    ...current,
                    thumbnailUrl: event.target.value,
                  }))
                }
                placeholder="https://example.com/thumbnail.jpg"
                className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-800 outline-none transition focus:border-sky-300 focus:bg-white"
              />
            </label>

            <label className="block md:col-span-2">
              <span className="text-sm font-semibold text-slate-700">Meeting URL</span>
              <input
                type="url"
                value={formState.recordingUrl}
                onChange={(event) =>
                  setFormState((current) => ({
                    ...current,
                    recordingUrl: event.target.value,
                  }))
                }
                placeholder="Link to meeting (optional)"
                className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-800 outline-none transition focus:border-sky-300 focus:bg-white"
              />
            </label>

            {formState.status === "finished" ? (
              <label className="block md:col-span-2">
                <span className="text-sm font-semibold text-slate-700">Recorded URL</span>
                <input
                  type="url"
                  value={formState.recordedUrl}
                  onChange={(event) =>
                    setFormState((current) => ({
                      ...current,
                      recordedUrl: event.target.value,
                    }))
                  }
                  placeholder="Link to recorded video (required for finished)"
                  className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-800 outline-none transition focus:border-sky-300 focus:bg-white"
                />
              </label>
            ) : null}

          </div>

          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={saveMeeting}
              disabled={!canSaveMeeting}
              className={`rounded-2xl px-5 py-3 text-sm font-semibold transition ${
                canSaveMeeting
                  ? "bg-slate-900 text-white hover:bg-slate-700"
                  : "cursor-not-allowed bg-slate-200 text-slate-400"
              }`}
            >
              {editingMeetingId ? "Save changes" : "Save meeting"}
            </button>
            <button
              type="button"
              onClick={resetForm}
              className="rounded-2xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition hover:border-sky-200 hover:text-sky-700"
            >
              Reset
            </button>
          </div>
        </article>
        <article className="rounded-3xl border border-slate-200 bg-white p-6 shadow-[0_18px_40px_rgba(15,23,42,0.05)]">
          <h3 className="text-xl font-semibold text-slate-900">Publishing Meeting</h3>
          <p className="mt-1 text-sm text-slate-500">
            Select a meeting, filter by status, then move it to on live or finished
            and save the value in Supabase.
          </p>

          <div className="mt-6 flex flex-wrap gap-3">
            {STATUS_FILTER_OPTIONS.map((status) => {
              const isActive = selectedStatusFilter === status;
              return (
                <button
                  key={status}
                  type="button"
                  onClick={() => setSelectedStatusFilter(status)}
                  className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
                    isActive
                      ? "bg-slate-900 text-white"
                      : "border border-slate-200 bg-white text-slate-700 hover:border-sky-200 hover:text-sky-700"
                  }`}
                >
                  {formatMeetingStatusLabel(status)}
                </button>
              );
            })}
          </div>

          <div className="mt-6 space-y-3">
            {filteredMeetings.length > 0 ? (
              filteredMeetings.map((meeting) => {
                const isSelected = meeting.id === selectedMeetingId;
                const finished = isMeetingFinished(meeting);

                return (
                  <button
                    key={meeting.id}
                    type="button"
                    onClick={() => setSelectedMeetingId(meeting.id)}
                    className={`w-full rounded-2xl border px-4 py-4 text-left transition ${
                      isSelected
                        ? "border-sky-300 bg-sky-50"
                        : "border-slate-200 bg-slate-50 hover:border-sky-200 hover:bg-white"
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-lg font-semibold text-slate-900">{meeting.title}</p>
                        <p className="mt-1 text-sm text-slate-500">Hosted by {meeting.host}</p>
                      </div>
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] ${getMeetingBadgeClasses(meeting.status)}`}
                      >
                        {meeting.status}
                      </span>
                    </div>
                    <p className="mt-3 text-sm text-slate-600">
                      {formatSessionTime(meeting)} | {meeting.seatLimit} seats
                    </p>
                    <p className="mt-2">
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] ${getRecordingBadgeClasses(meeting.recordingStatus)}`}
                      >
                        {getRecordingLabel(meeting.recordingStatus)}
                      </span>
                    </p>
                    <p className="mt-2 text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">
                      {finished ? "Finished session" : "Upcoming or running session"}
                    </p>
                  </button>
                );
              })
            ) : (
              <div className="rounded-2xl bg-slate-50 p-4 text-sm text-slate-500">
                No meetings found for the selected status.
              </div>
            )}
          </div>

          <div className="mt-6 rounded-3xl bg-slate-100 p-5">
            <p className="text-sm font-semibold uppercase tracking-[0.22em] text-slate-500">
              Selected Meeting Status
            </p>
            <p className="mt-3 text-lg font-semibold text-slate-900">
              {selectedMeeting
                ? isMeetingFinished(selectedMeeting)
                  ? "Finished and ready for the finished list"
                  : "Ready to publish as on live meeting"
                : "Select a meeting to publish"}
            </p>
            {selectedMeeting ? (
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div className="rounded-2xl bg-white p-3">
                  <p className="text-xs uppercase tracking-[0.16em] text-slate-400">Seat limit</p>
                  <p className="mt-1 text-sm font-semibold text-slate-900">
                    {selectedMeeting.seatLimit}
                  </p>
                </div>
                <div className="rounded-2xl bg-white p-3">
                  <p className="text-xs uppercase tracking-[0.16em] text-slate-400">Status</p>
                  <p className="mt-1 text-sm font-semibold text-slate-900">
                    {formatMeetingStatusLabel(selectedMeeting.status)}
                  </p>
                </div>
              </div>
            ) : null}
          </div>

          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={publishSelectedMeeting}
              disabled={!selectedMeeting}
              className={`rounded-2xl px-5 py-3 text-sm font-semibold transition ${
                selectedMeeting
                  ? "bg-[#1c67f6] text-white hover:bg-[#1557d5]"
                  : "cursor-not-allowed bg-slate-200 text-slate-400"
              }`}
            >
              Publish selected meeting
            </button>
            {selectedMeeting ? (
              <button
                type="button"
                onClick={() => startEditMeeting(selectedMeeting)}
                className="rounded-2xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition hover:border-sky-200 hover:text-sky-700"
              >
                Edit selected
              </button>
            ) : null}
          </div>
        </article>
      </section>

      <section className="mt-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-[0_18px_40px_rgba(15,23,42,0.05)]">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h3 className="text-xl font-semibold text-slate-900">Not Started Meetings</h3>
            <p className="mt-1 text-sm text-slate-500">
              Meetings saved but not yet started remain in this queue.
            </p>
          </div>
          <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-amber-700">
            {upcomingMeetings.length} not started
          </span>
        </div>

        {upcomingMeetings.length > 0 ? (
          <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {upcomingMeetings.map((meeting) => (
              <div
                key={meeting.id}
                className="rounded-3xl border border-slate-200 bg-slate-50 p-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-lg font-semibold text-slate-900">{meeting.title}</p>
                    <p className="mt-1 text-sm text-slate-600">Hosted by {meeting.host}</p>
                  </div>
                  <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-amber-700">
                    Not started
                  </span>
                </div>
                <p className="mt-4 text-sm text-slate-600">
                  {formatSessionTime(meeting)}
                </p>
                <p className="mt-2 text-sm text-slate-500">
                  Seat limit: {meeting.seatLimit}
                </p>
                <p className="mt-2">
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] ${getRecordingBadgeClasses(meeting.recordingStatus)}`}
                  >
                    {getRecordingLabel(meeting.recordingStatus)}
                  </span>
                </p>
                <div className="mt-4 flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => setSelectedMeetingId(meeting.id)}
                    className="rounded-2xl bg-[#1c67f6] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#1557d5]"
                  >
                    Select
                  </button>
                  <button
                    type="button"
                    onClick={() => startEditMeeting(meeting)}
                    className="rounded-2xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:border-sky-200 hover:text-sky-700"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteMeeting(meeting.id)}
                    className="rounded-2xl bg-rose-100 px-4 py-2 text-sm font-semibold text-rose-700 transition hover:bg-rose-200"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-6 rounded-2xl bg-slate-50 p-5 text-sm text-slate-500">
            No not started meetings available.
          </div>
        )}
      </section>

      <section className="mt-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-[0_18px_40px_rgba(15,23,42,0.05)]">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-xl font-semibold text-slate-900">Live User View</h3>
            <p className="mt-1 text-sm text-slate-500">
              Running live video appears here for users, with comments shown below.
            </p>
          </div>
          <span className="rounded-full bg-rose-100 px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-rose-700">
            {startingMeetings.filter((meeting) => meeting.liveStreamEnabled).length} live now
          </span>
        </div>

        {cameraError ? (
          <div className="mt-6 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
            Camera error: {cameraError}
          </div>
        ) : null}

        {startingMeetings.filter((meeting) => meeting.liveStreamEnabled).length > 0 ? (
          <div className="mt-6 space-y-6">
            {startingMeetings
              .filter((meeting) => meeting.liveStreamEnabled)
              .map((meeting) => (
                <div
                  key={`live-${meeting.id}`}
                  className="rounded-[2rem] border border-slate-200 bg-slate-50 p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h4 className="text-lg font-semibold text-slate-900">{meeting.title}</h4>
                      <p className="mt-1 text-sm text-slate-500">
                        {meeting.host} • {formatSessionTime(meeting)}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="rounded-full bg-rose-100 px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-rose-700">
                        Live
                      </span>
                      <span className="rounded-full bg-slate-900 px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-white">
                        {formatElapsedTime(meeting.liveStartedAt, liveNowMs)}
                      </span>
                    </div>
                  </div>

                  <div className="mt-5 overflow-hidden rounded-[1.75rem] border border-slate-200 bg-slate-950">
                    {cameraMeetingId === meeting.id && cameraStream ? (
                      <video
                        ref={cameraVideoRef}
                        autoPlay
                        muted
                        playsInline
                        className="h-[320px] w-full bg-slate-950 object-cover md:h-[420px]"
                      />
                    ) : meeting.liveStreamUrl ? (
                      <iframe
                        src={meeting.liveStreamUrl}
                        title={`${meeting.title} live stream`}
                        className="h-[320px] w-full bg-slate-950 md:h-[420px]"
                        allow="autoplay; encrypted-media; picture-in-picture"
                      />
                    ) : (
                      <div className="flex h-[320px] w-full items-center justify-center bg-gradient-to-br from-slate-950 via-slate-900 to-slate-800 text-white md:h-[420px]">
                        <div className="text-center">
                          <p className="text-lg font-semibold">Live video is enabled</p>
                          <p className="mt-2 text-sm text-slate-300">
                            Click `Start video` and allow browser camera permission to show your laptop video here.
                          </p>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="mt-5 rounded-[1.75rem] border border-slate-200 bg-white p-5">
                    <div className="flex flex-col gap-4 sm:flex-row">
                      <input
                        type="text"
                        value={liveViewerName}
                        onChange={(event) => setLiveViewerName(event.target.value)}
                        placeholder="User name"
                        className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-800 outline-none transition focus:border-sky-300 focus:bg-white sm:w-56"
                      />
                      <input
                        type="text"
                        value={liveCommentText}
                        onChange={(event) => setLiveCommentText(event.target.value)}
                        placeholder="Add a comment under the live video"
                        className="min-w-0 flex-1 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-800 outline-none transition focus:border-sky-300 focus:bg-white"
                      />
                      <button
                        type="button"
                        onClick={() => addLiveComment(meeting.id)}
                        className="rounded-2xl bg-[#1c67f6] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#1557d5]"
                      >
                        Post comment
                      </button>
                    </div>

                    <div className="mt-5">
                      <p className="text-sm font-semibold uppercase tracking-[0.18em] text-slate-500">
                        Live comments
                      </p>
                      {meeting.liveComments.length > 0 ? (
                        <div className="mt-4 space-y-3">
                          {[...meeting.liveComments]
                            .sort(
                              (first, second) =>
                                new Date(second.createdAt).getTime() -
                                new Date(first.createdAt).getTime(),
                            )
                            .map((comment) => (
                              <div
                                key={comment.id}
                                className="rounded-2xl border border-slate-200 bg-slate-50 p-4"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <p className="text-sm font-semibold text-slate-900">
                                    {comment.userName}
                                  </p>
                                  <p className="text-xs uppercase tracking-[0.16em] text-slate-400">
                                    {new Date(comment.createdAt).toLocaleString("en-IN")}
                                  </p>
                                </div>
                                <p className="mt-2 text-sm leading-6 text-slate-700">
                                  {comment.message}
                                </p>
                              </div>
                            ))}
                        </div>
                      ) : (
                        <div className="mt-4 rounded-2xl bg-slate-50 p-4 text-sm text-slate-500">
                          No comments yet for this live video.
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))}
          </div>
        ) : (
          <div className="mt-6 rounded-2xl bg-slate-50 p-5 text-sm text-slate-500">
            No live user video is running right now.
          </div>
        )}
      </section>
    </>
  );
}

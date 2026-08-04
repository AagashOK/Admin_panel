import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import ChapterManager from "./ChapterManager";
import NotesManager from "./NotesManager";
import QuestionManager from "./QuestionManager";
import SubjectManager from "./SubjectManager";
import VideoManager from "./VideoManager";
import AddQuiz from "../AddQuiz";
import BugReportsView from "../BugReportsView";
import CreateMeeting from "../CreateMeeting";
import DiscussionPage from "../DiscussionPage";
import PostUpdateAndNews from "../PostUpdateAndNews";
import PostQuestionPaper from "../PostQuestionPaper";
import UserSection from "../UserSection";
import RoleSection from "../RoleSection";
import { supabase } from "../../lib/supabaseClient";

type QuickAction = {
  id: string;
  label: string;
  summary: string;
  title: string;
  description: string;
  cards: Array<{ label: string; value: string }>;
  items: string[];
  icon: ReactNode;
};

type AdminDashboardProps = {
  adminUser: { name: string; role: string };
  onLogout: () => void;
};

type DashboardUserRow = {
  id?: string | null;
  gender?: string | null;
  user_type?: string | null;
  district?: string | null;
  school_name?: string | null;
  school_type?: string | null;
  medium_of_education?: string | null;
  standard?: string | number | null;
  class?: string | number | null;
  grade?: string | number | null;
  created_at?: string | null;
  updated_at?: string | null;
  referral_count?: number | string | null;
};

type DashboardBugRow = {
  id?: string | null;
  status?: string | null;
};

type DashboardFilters = {
  district: string;
  standard: string;
  medium: string;
  schoolType: string;
  gender: string;
  year: string;
};

const emptyFilters: DashboardFilters = {
  district: "all",
  standard: "all",
  medium: "all",
  schoolType: "all",
  gender: "all",
  year: "all",
};

type SidebarAction = {
  id: string;
  label: string;
  summary: string;
  order: number;
  icon: ReactNode;
};

type UserSectionItem = {
  id: string;
  label: string;
  summary: string;
  icon: ReactNode;
};

const monthLabels = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const pageSize = 1000;

const formatNumber = (value: number) => value.toLocaleString("en-IN");

const getTextValue = (value: unknown) =>
  value === null || value === undefined ? "" : String(value).trim();

const normalizeValue = (value: unknown) => getTextValue(value).toLowerCase();

const getStandardValue = (row: DashboardUserRow) =>
  getTextValue(row.standard ?? row.class ?? row.grade);

const isStudentRow = (row: DashboardUserRow) => {
  const userType = normalizeValue(row.user_type);
  return !userType || userType === "student";
};

const parseDate = (value: unknown) => {
  const textValue = getTextValue(value);
  if (!textValue) return null;

  const parsed = new Date(textValue);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const isToday = (value: unknown) => {
  const parsed = parseDate(value);
  if (!parsed) return false;

  const today = new Date();
  return (
    parsed.getFullYear() === today.getFullYear() &&
    parsed.getMonth() === today.getMonth() &&
    parsed.getDate() === today.getDate()
  );
};

const getYearValue = (value: unknown) => {
  const parsed = parseDate(value);
  return parsed ? String(parsed.getFullYear()) : "";
};

const uniqueSortedValues = (
  rows: DashboardUserRow[],
  getValue: (row: DashboardUserRow) => unknown,
) =>
  Array.from(new Set(rows.map((row) => getTextValue(getValue(row))).filter(Boolean))).sort(
    (first, second) => first.localeCompare(second, undefined, { numeric: true }),
  );

const countByValue = (
  rows: DashboardUserRow[],
  getValue: (row: DashboardUserRow) => unknown,
) => {
  const counts = new Map<string, number>();

  rows.forEach((row) => {
    const value = getTextValue(getValue(row)) || "Unknown";
    counts.set(value, (counts.get(value) ?? 0) + 1);
  });

  return Array.from(counts.entries())
    .map(([label, count]) => ({ label, count }))
    .sort((first, second) => second.count - first.count || first.label.localeCompare(second.label));
};

const getPercentage = (value: number, total: number) =>
  total > 0 ? Math.round((value / total) * 100) : 0;

const normalizeBugStatus = (status: unknown) => {
  const normalized = normalizeValue(status).replace(/[_-]/g, " ");
  if (normalized.includes("resolved") || normalized.includes("closed")) return "resolved";
  if (normalized.includes("progress")) return "progress";
  return "open";
};

const sidebarActions: SidebarAction[] = [
  {
    id: "add-quiz",
    label: "Add quiz",
    summary: "Create mock tests and weekly quizzes",
    order: 2,
    icon: (
      <path
        d="M12 4v16M4 12h16M6 6h4v4H6z"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.8"
      />
    ),
  },
  {
    id: "question-paper",
    label: "Post question paper",
    summary: "Upload model papers and revision sheets",
    order: 3,
    icon: (
      <path
        d="M8 3h6l4 4v11a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm6 0v4h4M9 11h6M9 15h6"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.8"
      />
    ),
  },
  {
    id: "updates-news",
    label: "Post updates/news",
    summary: "Publish platform notices and announcements",
    order: 5,
    icon: (
      <path
        d="M5 6.5A2.5 2.5 0 0 1 7.5 4H18v11.5A2.5 2.5 0 0 1 15.5 18H7.5A2.5 2.5 0 0 1 5 15.5v-9Zm4 2.5h6M9 12h6M9 15h4"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.8"
      />
    ),
  },
  {
    id: "create-meeting",
    label: "Create meeting",
    summary: "Create, publish, and manage live sessions",
    order: 4,
    icon: (
      <path
        d="M8 4v3M16 4v3M4 10h16M6 7h12a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Zm3 7h6M9 17h3"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.8"
      />
    ),
  },
];

const userSectionItems: UserSectionItem[] = [
  {
    id: "user-section",
    label: "User section",
    summary: "Monitor students, admins, and account activity",
    icon: (
      <path
        d="M16 19a4 4 0 0 0-8 0M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm7 7a4 4 0 0 0-3-3.87M17 4.13a4 4 0 0 1 0 7.75M5 19a4 4 0 0 1 3-3.87M7 4.13a4 4 0 0 0 0 7.75"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.8"
      />
    ),
  },
  {
    id: "role-section",
    label: "Role section",
    summary: "Manage and edit user admin/editor roles",
    icon: (
      <path
        d="M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4Z"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.8"
      />
    ),
  },
  {
    id: "discussion",
    label: "Discussion",
    summary: "Answer user question discussions",
    icon: (
      <path
        d="M5 6.5A2.5 2.5 0 0 1 7.5 4h9A2.5 2.5 0 0 1 19 6.5v5A2.5 2.5 0 0 1 16.5 14H12l-4.5 4v-4A2.5 2.5 0 0 1 5 11.5v-5Zm4 2h6M9 11h4"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.8"
      />
    ),
  },
];

const quickActions: QuickAction[] = [
  {
    id: "bug-reports",
    label: "Bug reports",
    summary: "Track issues from students and admins",
    title: "Bug Reports Center",
    description:
      "Review reported bugs, assign priorities, and monitor resolution progress.",
    cards: [
      { label: "Open Bugs", value: "23" },
      { label: "Critical", value: "5" },
      { label: "Resolved This Week", value: "14" },
    ],
    items: [
      "Payment page crash reported by 4 users",
      "Quiz timer mismatch in grade 10 mock tests",
      "Video playback lag in low bandwidth mode",
      "Push notification retry issue under review",
    ],
    icon: (
      <path
        d="M9 3h6l1 2h2.5a1.5 1.5 0 0 1 0 3H18v4.5A4.5 4.5 0 0 1 13.5 17h-3A4.5 4.5 0 0 1 6 12.5V8H5.5a1.5 1.5 0 0 1 0-3H8l1-2Zm1.5 7.5h3m-3 3h3"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.8"
      />
    ),
  },
  {
    id: "videos",
    label: "Post videos",
    summary: "Manage recorded lessons and explainers",
    title: "Video Library",
    description:
      "Upload chapter videos, organize playlists, and track viewing performance.",
    cards: [
      { label: "Live Videos", value: "215" },
      { label: "New Uploads", value: "11" },
      { label: "Total Views", value: "48K" },
    ],
    items: [
      "Biology reproduction chapter uploaded",
      "Math tricks playlist watched 4,500 times",
      "Physics derivation video ready for subtitle review",
      "Low-resolution stream enabled for rural districts",
    ],
    icon: (
      <path
        d="M6 7.5A2.5 2.5 0 0 1 8.5 5h5A2.5 2.5 0 0 1 16 7.5v9a2.5 2.5 0 0 1-2.5 2.5h-5A2.5 2.5 0 0 1 6 16.5v-9Zm10 2 3-2v9l-3-2"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.8"
      />
    ),
  },
  {
    id: "questions",
    label: "Post question",
    summary: "Create single questions and practice sets",
    title: "Question Posting",
    description:
      "Post topic questions, assign tags, and publish instant practice exercises.",
    cards: [
      { label: "Questions Added", value: "1,240" },
      { label: "Needs Review", value: "32" },
      { label: "Solved Today", value: "684" },
    ],
    items: [
      "Algebra short-answer set published for grade 10",
      "English grammar practice question added",
      "Question moderation queue contains 32 items",
      "Top-performing question solved by 410 students",
    ],
    icon: (
      <path
        d="M12 18h.01M9.2 9a2.8 2.8 0 1 1 5.1 1.6c-.8 1-1.8 1.5-2.3 2.4-.2.4-.3.7-.3 1M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.8"
      />
    ),
  },
  {
    id: "chapter",
    label: "Post chapter",
    summary: "Organize lessons chapter by chapter",
    title: "Chapter Publishing",
    description:
      "Create new chapters, map lessons, and control publishing order for each subject.",
    cards: [
      { label: "Chapters Live", value: "96" },
      { label: "Draft Chapters", value: "13" },
      { label: "Updated This Month", value: "22" },
    ],
    items: [
      "New civics chapter structure created",
      "Grade 12 chemistry chapter reordered",
      "Chapter completion metadata synced successfully",
      "Tamil literature unit draft moved to review",
    ],
    icon: (
      <path
        d="M6 5.5A2.5 2.5 0 0 1 8.5 3H18v15.5a2.5 2.5 0 0 0-2.5-2.5H6V5.5Zm0 0v10.5A2.5 2.5 0 0 1 8.5 18H18"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.8"
      />
    ),
  },
  {
    id: "notes",
    label: "Add notes",
    summary: "Upload study notes and reference materials",
    title: "Notes Management",
    description:
      "Create, organize, and publish study notes for each standard, subject, and chapter from one place.",
    cards: [
      { label: "Notes Live", value: "148" },
      { label: "Draft Notes", value: "19" },
      { label: "Downloads", value: "12.6K" },
    ],
    items: [
      "Physics revision notes uploaded for grade 12",
      "Biology handwritten summary moved to review",
      "Math formula sheet downloaded 840 times this week",
      "Tamil grammar notes tagged for chapter-wise access",
    ],
    icon: (
      <path
        d="M8 3h6l4 4v12a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm6 0v4h4M9 11h6M9 15h6M9 19h4"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.8"
      />
    ),
  },
  {
    id: "subject",
    label: "Post subject",
    summary: "Create subjects and assign learning paths",
    title: "Subject Management",
    description:
      "Maintain subjects, allocate chapters, and connect them to the right student groups.",
    cards: [
      { label: "Subjects Active", value: "18" },
      { label: "Mapped Districts", value: "12" },
      { label: "Recently Updated", value: "5" },
    ],
    items: [
      "Computer science subject added for grade 12",
      "Economics subject mapped to 4 new schools",
      "Subject icons updated in student app",
      "Science learning path revised for term 2",
    ],
    icon: (
      <path
        d="M4 8.5 12 4l8 4.5-8 4.5-8-4.5Zm3 2v4.5l5 3 5-3v-4.5"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.8"
      />
    ),
  },
];

function DashboardHome() {
  const [users, setUsers] = useState<DashboardUserRow[]>([]);
  const [bugs, setBugs] = useState<DashboardBugRow[]>([]);
  const [filters, setFilters] = useState<DashboardFilters>(emptyFilters);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    let mounted = true;

    const fetchDashboardData = async () => {
      setIsLoading(true);
      setLoadError("");

      const loadedUsers: DashboardUserRow[] = [];
      let from = 0;

      while (mounted) {
        const { data, error } = await supabase
          .from("users")
          .select(
            "id, gender, user_type, district, school_name, school_type, medium_of_education, standard, created_at, updated_at, referral_count",
          )
          .order("created_at", { ascending: true })
          .range(from, from + pageSize - 1);

        if (error) {
          setLoadError(error.message || "Failed to load dashboard users.");
          setUsers([]);
          setBugs([]);
          setIsLoading(false);
          return;
        }

        loadedUsers.push(...(((data as DashboardUserRow[]) ?? [])));

        if (!data || data.length < pageSize) break;
        from += pageSize;
      }

      const { data: bugRows, error: bugError } = await supabase
        .from("bugs")
        .select("id, status");

      if (!mounted) return;

      if (bugError) {
        setLoadError(bugError.message || "Failed to load bug data.");
      }

      setUsers(loadedUsers);
      setBugs((bugRows as DashboardBugRow[]) ?? []);
      setIsLoading(false);
    };

    void fetchDashboardData();

    return () => {
      mounted = false;
    };
  }, []);

  const studentUsers = useMemo(() => users.filter(isStudentRow), [users]);

  const filterOptions = useMemo(
    () => ({
      districts: uniqueSortedValues(studentUsers, (row) => row.district),
      standards: uniqueSortedValues(studentUsers, getStandardValue),
      mediums: uniqueSortedValues(studentUsers, (row) => row.medium_of_education),
      schoolTypes: uniqueSortedValues(studentUsers, (row) => row.school_type),
      genders: uniqueSortedValues(studentUsers, (row) => row.gender),
      years: Array.from(
        new Set(
          studentUsers
            .map((row) => getYearValue(row.created_at))
            .filter(Boolean),
        ),
      ).sort((first, second) => Number(second) - Number(first)),
    }),
    [studentUsers],
  );

  const filteredUsers = useMemo(() => {
    return studentUsers.filter((row) => {
      const district = normalizeValue(row.district);
      const standard = normalizeValue(getStandardValue(row));
      const medium = normalizeValue(row.medium_of_education);
      const schoolType = normalizeValue(row.school_type);
      const gender = normalizeValue(row.gender);
      const year = getYearValue(row.created_at);

      return (
        (filters.district === "all" || district === filters.district.toLowerCase()) &&
        (filters.standard === "all" || standard === filters.standard.toLowerCase()) &&
        (filters.medium === "all" || medium === filters.medium.toLowerCase()) &&
        (filters.schoolType === "all" ||
          schoolType === filters.schoolType.toLowerCase()) &&
        (filters.gender === "all" || gender === filters.gender.toLowerCase()) &&
        (filters.year === "all" || year === filters.year)
      );
    });
  }, [filters, studentUsers]);

  const activeToday = useMemo(
    () => filteredUsers.filter((row) => isToday(row.updated_at)).length,
    [filteredUsers],
  );

  const totalReferrals = useMemo(
    () =>
      filteredUsers.reduce((total, row) => {
        const count = Number(row.referral_count ?? 0);
        return total + (Number.isFinite(count) ? count : 0);
      }, 0),
    [filteredUsers],
  );

  const standardCounts = useMemo(
    () => countByValue(filteredUsers, getStandardValue),
    [filteredUsers],
  );

  const districtCounts = useMemo(
    () => countByValue(filteredUsers, (row) => row.district).slice(0, 8),
    [filteredUsers],
  );

  const schoolsUsed = useMemo(
    () =>
      new Set(
        filteredUsers
          .map((row) => getTextValue(row.school_name).toLowerCase())
          .filter(Boolean),
      ).size,
    [filteredUsers],
  );

  const monthlyAdmissions = useMemo(() => {
    const counts = monthLabels.map((month) => ({ month, count: 0 }));

    filteredUsers.forEach((row) => {
      const createdAt = parseDate(row.created_at);
      if (!createdAt) return;
      counts[createdAt.getMonth()].count += 1;
    });

    return counts;
  }, [filteredUsers]);

  const tenthStudents =
    standardCounts.find((item) => item.label === "10")?.count ?? 0;
  const twelfthStudents =
    standardCounts.find((item) => item.label === "12")?.count ?? 0;
  const maxAdmissions = Math.max(1, ...monthlyAdmissions.map(({ count }) => count));
  const maxDistrictCount = Math.max(1, ...districtCounts.map(({ count }) => count));
  const visibleStudentTotal = filteredUsers.length;
  const totalStudentCount = studentUsers.length;
  const activeFilterCount = Object.values(filters).filter((value) => value !== "all").length;
  const resolvedBugs = bugs.filter((bug) => normalizeBugStatus(bug.status) === "resolved").length;
  const openBugs = bugs.filter((bug) => normalizeBugStatus(bug.status) !== "resolved").length;

  const overviewStats = [
    {
      label: "Schools Used",
      value: formatNumber(schoolsUsed),
      note: `${formatNumber(activeToday)} active today`,
    },
    {
      label: "Students",
      value: formatNumber(visibleStudentTotal),
      note:
        activeFilterCount > 0
          ? `${formatNumber(totalStudentCount)} total before filters`
          : "All registered learners",
    },
    {
      label: "10th Students",
      value: formatNumber(tenthStudents),
      note: `${getPercentage(tenthStudents, visibleStudentTotal)}% of visible students`,
    },
    {
      label: "12th Students",
      value: formatNumber(twelfthStudents),
      note: `${getPercentage(twelfthStudents, visibleStudentTotal)}% of visible students`,
    },
    {
      label: "Updated Today",
      value: formatNumber(activeToday),
      note: "Users with account activity today",
    },
    {
      label: "Referrals",
      value: formatNumber(totalReferrals),
      note: "Total referral count from visible users",
    },
  ];

  const progressStats = standardCounts.slice(0, 4).map((item) => ({
    label: `Standard ${item.label}`,
    value: getPercentage(item.count, visibleStudentTotal),
    detail: `${formatNumber(item.count)} students in this filter`,
  }));

  const bugStatus = [
    { label: "Total Bugs", value: bugs.length, note: "Across all tracked modules" },
    { label: "Resolved", value: resolvedBugs, note: "Closed by engineering and QA" },
    { label: "Open Reports", value: openBugs, note: "Awaiting triage or fixes" },
  ];

  const handleFilterChange = (key: keyof DashboardFilters, value: string) => {
    setFilters((current) => ({ ...current, [key]: value }));
  };

  return (
    <>
      <header className="rounded-[2rem] border border-slate-200 bg-gradient-to-r from-white via-sky-50 to-cyan-50 p-6 shadow-[0_24px_70px_rgba(15,23,42,0.06)] lg:p-8">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.35em] text-sky-600">
              Student Dashboard Overview
            </p>
            <h2 className="mt-3 text-3xl font-bold text-slate-900 sm:text-4xl">
              Welcome back, Admin
            </h2>
            <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-600 sm:text-base">
              Monitor student growth, revenue status, district activity, and bug
              tracking in one dashboard view.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-sky-200 bg-white px-4 py-4">
              <p className="text-xs uppercase tracking-[0.28em] text-slate-400">
                Today
              </p>
              <p className="mt-2 text-2xl font-bold text-slate-900">
                {formatNumber(activeToday)}
              </p>
              <p className="mt-1 text-sm text-slate-500">
                Student records updated
              </p>
            </div>
            <div className="rounded-2xl border border-emerald-200 bg-white px-4 py-4">
              <p className="text-xs uppercase tracking-[0.28em] text-slate-400">
                Referrals
              </p>
              <p className="mt-2 text-2xl font-bold text-slate-900">
                {formatNumber(totalReferrals)}
              </p>
              <p className="mt-1 text-sm text-slate-500">
                From visible students
              </p>
            </div>
          </div>
        </div>
      </header>

      <section className="mt-6 rounded-3xl border border-slate-200 bg-white p-5 shadow-[0_18px_40px_rgba(15,23,42,0.05)]">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
          <div>
            <h3 className="text-lg font-semibold text-slate-900">Dashboard Filters</h3>
            <p className="mt-1 text-sm text-slate-500">
              Showing {formatNumber(visibleStudentTotal)} of {formatNumber(totalStudentCount)} Supabase student records.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setFilters(emptyFilters)}
            className="shrink-0 rounded-2xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-50"
          >
            Reset filters
          </button>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
          {[
            { key: "district", label: "District", options: filterOptions.districts },
            { key: "standard", label: "Standard", options: filterOptions.standards },
            { key: "medium", label: "Medium", options: filterOptions.mediums },
            { key: "schoolType", label: "School Type", options: filterOptions.schoolTypes },
            { key: "gender", label: "Gender", options: filterOptions.genders },
            { key: "year", label: "Admission Year", options: filterOptions.years },
          ].map((filter) => (
            <label key={filter.key} className="block">
              <span className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">
                {filter.label}
              </span>
              <select
                value={filters[filter.key as keyof DashboardFilters]}
                onChange={(event) =>
                  handleFilterChange(
                    filter.key as keyof DashboardFilters,
                    event.target.value,
                  )
                }
                className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm font-medium text-slate-700 outline-none transition focus:border-sky-300 focus:bg-white"
              >
                <option value="all">All</option>
                {filter.options.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>

        {isLoading ? (
          <p className="mt-4 text-sm font-medium text-sky-700">Loading Supabase dashboard data...</p>
        ) : loadError ? (
          <p className="mt-4 text-sm font-medium text-rose-600">
            Failed to load dashboard data: {loadError}
          </p>
        ) : null}
      </section>

      <section className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {overviewStats.map((stat) => (
          <article
            key={stat.label}
            className="rounded-3xl border border-slate-200 bg-white p-5 shadow-[0_18px_40px_rgba(15,23,42,0.05)]"
          >
            <p className="text-sm font-medium text-slate-500">{stat.label}</p>
            <p className="mt-3 text-3xl font-bold text-slate-900">
              {stat.value}
            </p>
            <p className="mt-2 text-sm text-sky-700">{stat.note}</p>
          </article>
        ))}
      </section>

      <section className="mt-6 grid gap-6 xl:grid-cols-[1.55fr_1fr]">
        <article className="rounded-3xl border border-slate-200 bg-white p-6 shadow-[0_18px_40px_rgba(15,23,42,0.05)]">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h3 className="text-xl font-semibold text-slate-900">
                Monthly Student Additions
              </h3>
              <p className="mt-1 text-sm text-slate-500">
                Month-wise view of how many students were added.
              </p>
            </div>
            <span className="rounded-full bg-sky-100 px-3 py-1 text-xs font-semibold uppercase tracking-[0.28em] text-sky-700">
              {filters.year === "all" ? "All" : filters.year}
            </span>
          </div>

          <div className="mt-8 flex h-72 items-end gap-3 overflow-x-auto pb-2">
            {monthlyAdmissions.map((item) => (
              <div
                key={item.month}
                className="flex min-w-[56px] flex-1 flex-col items-center gap-3"
              >
                <div className="text-xs text-slate-500">{item.count}</div>
                <div className="flex h-56 w-full items-end rounded-2xl bg-slate-100 p-2">
                  <div
                    className="w-full rounded-xl bg-gradient-to-t from-sky-600 via-cyan-500 to-cyan-300"
                    style={{ height: `${(item.count / maxAdmissions) * 100}%` }}
                  />
                </div>
                <div className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-400">
                  {item.month}
                </div>
              </div>
            ))}
          </div>
        </article>

        <article className="rounded-3xl border border-slate-200 bg-white p-6 shadow-[0_18px_40px_rgba(15,23,42,0.05)]">
          <h3 className="text-xl font-semibold text-slate-900">
            Student Distribution
          </h3>
          <p className="mt-1 text-sm text-slate-500">
            Visible students grouped by standard.
          </p>

          <div className="mt-8 space-y-6">
            {progressStats.length > 0 ? progressStats.map((item) => (
              <div key={item.label}>
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium text-slate-800">
                    {item.label}
                  </span>
                  <span className="font-semibold text-sky-700">
                    {item.value}%
                  </span>
                </div>
                <div className="mt-3 h-4 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-sky-500 via-cyan-500 to-emerald-400"
                    style={{ width: `${item.value}%` }}
                  />
                </div>
                <p className="mt-2 text-sm text-slate-500">{item.detail}</p>
              </div>
            )) : (
              <p className="rounded-2xl bg-slate-50 p-4 text-sm text-slate-500">
                No standard data is available for the current filters.
              </p>
            )}
          </div>

          <div className="mt-8 grid gap-4">
            {[
              {
                label: "Visible Students",
                value: formatNumber(visibleStudentTotal),
                note: "After applying dashboard filters",
              },
              {
                label: "Total Referrals",
                value: formatNumber(totalReferrals),
                note: "Sum of referral_count in visible records",
              },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4"
              >
                <p className="text-sm font-medium text-emerald-800">
                  {item.label}
                </p>
                <p className="mt-2 text-2xl font-bold text-slate-900">
                  {item.value}
                </p>
                <p className="mt-1 text-sm text-slate-500">{item.note}</p>
              </div>
            ))}
          </div>
        </article>
      </section>

      <section className="mt-6 grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
        <article className="rounded-3xl border border-slate-200 bg-white p-6 shadow-[0_18px_40px_rgba(15,23,42,0.05)]">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h3 className="text-xl font-semibold text-slate-900">
                District Wise Students
              </h3>
              <p className="mt-1 text-sm text-slate-500">
                Student count by district.
              </p>
            </div>
            <p className="text-sm text-slate-400">Top districts</p>
          </div>

          <div className="mt-6 space-y-4">
            {districtCounts.length > 0 ? districtCounts.map((item) => (
              <div key={item.label}>
                <div className="mb-2 flex items-center justify-between text-sm">
                  <span className="font-medium text-slate-700">
                    {item.label}
                  </span>
                  <span className="font-semibold text-sky-700">
                    {formatNumber(item.count)}
                  </span>
                </div>
                <div className="h-3 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-indigo-500 via-sky-500 to-cyan-400"
                    style={{
                      width: `${(item.count / maxDistrictCount) * 100}%`,
                    }}
                  />
                </div>
              </div>
            )) : (
              <p className="rounded-2xl bg-slate-50 p-4 text-sm text-slate-500">
                No district data is available for the current filters.
              </p>
            )}
          </div>
        </article>

        <article className="rounded-3xl border border-slate-200 bg-white p-6 shadow-[0_18px_40px_rgba(15,23,42,0.05)]">
          <h3 className="text-xl font-semibold text-slate-900">Bug Status</h3>
          <p className="mt-1 text-sm text-slate-500">
            Track issue reports and resolved counts.
          </p>

          <div className="mt-6 grid gap-4">
            {bugStatus.map((item, index) => (
              <div
                key={item.label}
                className={`rounded-2xl p-4 ${
                  index === 0
                    ? "bg-rose-50"
                    : index === 1
                      ? "bg-emerald-50"
                      : "bg-amber-50"
                }`}
              >
                <p className="text-sm font-medium text-slate-600">
                  {item.label}
                </p>
                <p className="mt-2 text-3xl font-bold text-slate-900">
                  {item.value}
                </p>
                <p className="mt-1 text-sm text-slate-500">{item.note}</p>
              </div>
            ))}
          </div>
        </article>
      </section>
    </>
  );
}

type DetailViewProps = {
  action: QuickAction;
};

function DetailView({ action }: DetailViewProps) {
  return (
    <>
      <header className="rounded-[2rem] border border-slate-200 bg-gradient-to-r from-white via-sky-50 to-cyan-50 p-6 shadow-[0_24px_70px_rgba(15,23,42,0.06)] lg:p-8">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.35em] text-sky-600">
              Quick Action Details
            </p>
            <div className="mt-4 flex items-center gap-4">
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-sky-100 text-sky-700">
                <svg viewBox="0 0 24 24" className="h-7 w-7">
                  {action.icon}
                </svg>
              </span>
              <div>
                <h2 className="text-3xl font-bold text-slate-900">
                  {action.title}
                </h2>
                <p className="mt-2 text-sm text-slate-600">
                  {action.description}
                </p>
              </div>
            </div>
          </div>
        </div>
      </header>

      <section className="mt-6 grid gap-4 md:grid-cols-3">
        {action.cards.map((card) => (
          <article
            key={card.label}
            className="rounded-3xl border border-slate-200 bg-white p-5 shadow-[0_18px_40px_rgba(15,23,42,0.05)]"
          >
            <p className="text-sm font-medium text-slate-500">{card.label}</p>
            <p className="mt-3 text-3xl font-bold text-slate-900">
              {card.value}
            </p>
          </article>
        ))}
      </section>

      <section className="mt-6 grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
        <article className="rounded-3xl border border-slate-200 bg-white p-6 shadow-[0_18px_40px_rgba(15,23,42,0.05)]">
          <h3 className="text-xl font-semibold text-slate-900">
            Recent Activity
          </h3>
          <p className="mt-1 text-sm text-slate-500">
            Latest work and updates inside this admin section.
          </p>

          <div className="mt-6 space-y-4">
            {action.items.map((item, index) => (
              <div
                key={item}
                className="flex items-start gap-4 rounded-2xl border border-slate-200 bg-slate-50 p-4"
              >
                <span className="mt-1 flex h-8 w-8 items-center justify-center rounded-full bg-sky-600 text-sm font-semibold text-white">
                  {index + 1}
                </span>
                <p className="text-base text-slate-700">{item}</p>
              </div>
            ))}
          </div>
        </article>
        <article className="rounded-3xl border border-slate-200 bg-white p-6 shadow-[0_18px_40px_rgba(15,23,42,0.05)]">
          <h3 className="text-xl font-semibold text-slate-900">
            Section Focus
          </h3>
          <p className="mt-1 text-sm text-slate-500">
            What this admin section is handling right now.
          </p>

          <div className="mt-6 rounded-3xl bg-slate-100 p-5">
            <p className="text-base leading-7 text-slate-700">
              {action.description}
            </p>
          </div>

          <div className="mt-6 rounded-3xl bg-sky-50 p-5">
            <p className="text-sm font-semibold uppercase tracking-[0.25em] text-sky-700">
              Current Focus
            </p>
            <p className="mt-3 text-lg font-semibold text-slate-900">
              {action.summary}
            </p>
          </div>
        </article>
      </section>
    </>
  );
}

export default function AdminDashboard({ adminUser, onLogout }: AdminDashboardProps) {
  const [selectedPage, setSelectedPage] = useState<string>("dashboard");
  const selectedQuickAction =
    quickActions.find((action) => action.id === selectedPage) ?? quickActions[0];

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#f4f7fb] text-slate-800 lg:h-screen lg:overflow-y-hidden">
      <div className="mx-auto flex min-h-screen max-w-[1600px] flex-col gap-5 px-3 py-4 lg:h-screen lg:flex-row lg:gap-5 lg:px-5 lg:py-4">
        <aside className="w-full lg:h-full lg:w-[280px] lg:flex-shrink-0 lg:overflow-y-auto lg:pr-1">
          <div className="rounded-[1.75rem] border border-slate-200 bg-white p-5 shadow-[0_24px_70px_rgba(15,23,42,0.08)]">
            <div className="flex items-center gap-4 border-b border-slate-200 pb-6">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#1c67f6] text-white shadow-lg shadow-blue-500/20">
                <svg
                  viewBox="0 0 24 24"
                  className="h-6 w-6"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                >
                  <path
                    d="m12 5 7 3.5-7 3.5-7-3.5L12 5Zm7 6.5-7 3.5-7-3.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d="m19 14.5-7 3.5-7-3.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>

              <div className="min-w-0 flex-1">
                <p className="text-[1.8rem] font-bold tracking-tight text-[#1c67f6] truncate" title={adminUser.name}>
                  {adminUser.name}
                </p>
                <p className="mt-1 inline-flex rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  {adminUser.role}
                </p>
              </div>
            </div>

            <div className="mt-6 rounded-2xl bg-slate-100 px-4 py-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="h-3 w-3 rounded-full bg-emerald-500 animate-pulse" />
                  <p className="text-lg font-semibold text-[#1c67f6]">
                    Status
                  </p>
                </div>
                <span className="text-sm font-medium text-slate-600">Online</span>
              </div>
            </div>

            <div className="mt-8">
              <p className="text-sm font-semibold uppercase tracking-[0.28em] text-slate-400">
                Main
              </p>

              <div className="mt-4 space-y-2">
                <button
                  type="button"
                  onClick={() => setSelectedPage("dashboard")}
                  className={`flex w-full items-center gap-3 rounded-2xl px-4 py-3.5 text-left transition ${
                    selectedPage === "dashboard"
                      ? "bg-[#1c67f6] text-white shadow-lg shadow-blue-500/20"
                      : "hover:bg-slate-100"
                  }`}
                >
                  <span
                    className={`flex h-10 w-10 items-center justify-center rounded-2xl ${
                      selectedPage === "dashboard"
                        ? "bg-white/15"
                        : "bg-sky-50 text-[#1c67f6]"
                    }`}
                  >
                    <svg
                      viewBox="0 0 24 24"
                      className="h-5 w-5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                    >
                      <path
                        d="M5 12 12 5l7 7-7 7-7-7Z"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </span>
                  <span className="text-xl font-semibold">Dashboard</span>
                </button>
              </div>
            </div>

            <div className="mt-8">
              <p className="text-sm font-semibold uppercase tracking-[0.28em] text-slate-400">
                Quick Actions
              </p>

              <div className="mt-5 space-y-2">
                {sidebarActions.map((action) => {
                  const isActive = selectedPage === action.id;

                  return (
                    <button
                      key={action.id}
                      type="button"
                      onClick={() => setSelectedPage(action.id)}
                      className={`flex w-full items-center gap-4 rounded-2xl px-4 py-3.5 text-left transition ${
                        isActive
                          ? "bg-slate-100 ring-1 ring-sky-200"
                          : "hover:bg-slate-100"
                      }`}
                    >
                      <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-sky-50 text-[#1c67f6]">
                        <svg
                          viewBox="0 0 24 24"
                          className="h-5 w-5"
                          aria-hidden="true"
                        >
                          {action.icon}
                        </svg>
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-lg font-medium text-slate-700">
                          {action.label}
                        </p>
                        <p className="mt-1 text-sm text-slate-400">
                          {action.summary}
                        </p>
                      </div>
                      <span className="text-xs font-semibold uppercase tracking-[0.24em] text-slate-300">
                        {action.order}
                      </span>
                    </button>
                  );
                })}

                {quickActions.map((action, index) => {
                  const isActive = selectedPage === action.id;
                  const quickActionOrder = index === 0 ? 1 : index + 3;

                  return (
                    <button
                      key={action.id}
                      type="button"
                      onClick={() => setSelectedPage(action.id)}
                      className={`flex w-full items-center gap-4 rounded-2xl px-4 py-3.5 text-left transition ${
                        isActive
                          ? "bg-slate-100 ring-1 ring-sky-200"
                          : "hover:bg-slate-100"
                      }`}
                    >
                      <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-sky-50 text-[#1c67f6]">
                        <svg
                          viewBox="0 0 24 24"
                          className="h-5 w-5"
                          aria-hidden="true"
                        >
                          {action.icon}
                        </svg>
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-lg font-medium text-slate-700">
                          {action.label}
                        </p>
                        <p className="mt-1 text-sm text-slate-400">
                          {action.summary}
                        </p>
                      </div>
                      <span className="text-xs font-semibold uppercase tracking-[0.24em] text-slate-300">
                        {quickActionOrder}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-8">
              <p className="text-sm font-semibold uppercase tracking-[0.28em] text-slate-400">
                Users
              </p>

              <div className="mt-5 space-y-2">
                {userSectionItems.map((item) => {
                  const isActive = selectedPage === item.id;

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedPage(item.id)}
                      className={`flex w-full items-center gap-4 rounded-2xl px-4 py-3.5 text-left transition ${
                        isActive
                          ? "bg-slate-100 ring-1 ring-sky-200"
                          : "hover:bg-slate-100"
                      }`}
                    >
                      <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-sky-50 text-[#1c67f6]">
                        <svg
                          viewBox="0 0 24 24"
                          className="h-5 w-5"
                          aria-hidden="true"
                        >
                          {item.icon}
                        </svg>
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-lg font-medium text-slate-700">
                          {item.label}
                        </p>
                        <p className="mt-1 text-sm text-slate-400">
                          {item.summary}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-8">
              <p className="text-sm font-semibold uppercase tracking-[0.28em] text-slate-400">
                Account
              </p>

              <div className="mt-5 space-y-2">
                <button
                  type="button"
                  className="flex w-full items-center gap-4 rounded-2xl px-4 py-3.5 text-left transition hover:bg-slate-100"
                >
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-violet-50 text-violet-600">
                    <svg
                      viewBox="0 0 24 24"
                      className="h-5 w-5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                    >
                      <path
                        d="M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Z"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <path
                        d="m4 13 1.2.3a7.9 7.9 0 0 0 .6 1.5l-.7 1.1 1.8 1.8 1.1-.7c.5.3 1 .5 1.5.6L11 20h2l.3-1.2c.5-.1 1-.3 1.5-.6l1.1.7 1.8-1.8-.7-1.1c.3-.5.5-1 .6-1.5L20 13v-2l-1.2-.3a7.9 7.9 0 0 0-.6-1.5l.7-1.1-1.8-1.8-1.1.7a7.9 7.9 0 0 0-1.5-.6L13 4h-2l-.3 1.2c-.5.1-1 .3-1.5.6l-1.1-.7-1.8 1.8.7 1.1c-.3.5-.5 1-.6 1.5L4 11v2Z"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </span>
                  <span className="text-lg font-medium text-slate-700">
                    Settings
                  </span>
                </button>

                <button
                  type="button"
                  onClick={onLogout}
                  className="flex w-full items-center gap-4 rounded-2xl px-4 py-3.5 text-left transition hover:bg-rose-50"
                >
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-50 text-amber-700">
                    <svg
                      viewBox="0 0 24 24"
                      className="h-5 w-5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                    >
                      <path
                        d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <path
                        d="m16 17 5-5-5-5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <path
                        d="M21 12H9"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </span>
                  <span className="text-lg font-medium text-slate-700">
                    Logout
                  </span>
                </button>
              </div>
            </div>
          </div>
        </aside>

        <main className="min-w-0 flex-1 lg:h-full lg:overflow-y-auto lg:pr-2">
          {selectedPage === "dashboard" ? (
            <DashboardHome />
          ) : selectedPage === "user-section" ? (
            <UserSection />
          ) : selectedPage === "role-section" ? (
            <RoleSection />
          ) : selectedPage === "discussion" ? (
            <DiscussionPage />
          ) : selectedPage === "bug-reports" ? (
            <BugReportsView action={selectedQuickAction} />
          ) : selectedPage === "question-paper" ? (
            <PostQuestionPaper />
          ) : selectedPage === "updates-news" ? (
            <PostUpdateAndNews />
          ) : selectedPage === "create-meeting" ? (
            <CreateMeeting />
          ) : selectedPage === "add-quiz" ? (
            <AddQuiz />
          ) : selectedPage === "videos" ? (
            <VideoManager />
          ) : selectedPage === "questions" ? (
            <QuestionManager />
          ) : selectedPage === "chapter" ? (
            <ChapterManager />
          ) : selectedPage === "subject" ? (
            <SubjectManager />
          ) : selectedPage === "notes" ? (
            <NotesManager />
          ) : (
            <DetailView action={selectedQuickAction} />
          )}
        </main>
      </div>
    </div>
  );
}

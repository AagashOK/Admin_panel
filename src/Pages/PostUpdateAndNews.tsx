import { useEffect, useState } from "react";
import { supabase } from "../lib/supabaseClient";

type PublishedPost = {
  id: string;
  title: string;
  content: string;
  publishedAt: string;
  rawPublishedAt: string | null;
  recipientCount: number;
};

/** Supabase table for admin-posted news (columns: title, content; created_at recommended for ordering). */
const newsTableName = "news";

const formatPublishedAt = (date: Date) =>
  date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

const getTextValue = (value: unknown): string => {
  if (typeof value !== "string") return "";
  return value.trim();
};

const getPublishedPostFromRow = (row: Record<string, unknown>): PublishedPost | null => {
  const rawId = row.id;
  const id =
    typeof rawId === "string" || typeof rawId === "number"
      ? String(rawId)
      : "";

  if (!id) return null;

  const createdAt =
    typeof row.created_at === "string"
      ? row.created_at
      : typeof row.published_at === "string"
        ? row.published_at
        : null;

  return {
    id,
    title: getTextValue(row.title) || "Untitled news",
    content: getTextValue(row.content),
    rawPublishedAt: createdAt,
    recipientCount: 1,
    publishedAt: createdAt
      ? formatPublishedAt(new Date(createdAt))
      : formatPublishedAt(new Date()),
  };
};

const groupPublishedPosts = (posts: PublishedPost[]) => {
  const groupedPosts = new Map<string, PublishedPost>();

  posts.forEach((post) => {
    const groupKey = `${post.title}__${post.content}__${post.rawPublishedAt ?? post.id}`;
    const existingPost = groupedPosts.get(groupKey);

    if (existingPost) {
      existingPost.recipientCount += 1;
      return;
    }

    groupedPosts.set(groupKey, { ...post });
  });

  return Array.from(groupedPosts.values());
};

const loadNewsFromTable = async (tableName: string) => {
  const orderedResponse = await supabase
    .from(tableName)
    .select("*")
    .order("created_at", { ascending: false });

  if (!orderedResponse.error) {
    return {
      data: (orderedResponse.data ?? []) as Record<string, unknown>[],
      error: null,
    };
  }

  const plainResponse = await supabase.from(tableName).select("*");

  return {
    data: (plainResponse.data ?? []) as Record<string, unknown>[],
    error: plainResponse.error ? plainResponse.error : null,
  };
};

export default function PostUpdateAndNews() {
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [publishedPosts, setPublishedPosts] = useState<PublishedPost[]>([]);
  const [publishMessage, setPublishMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [activeTableName, setActiveTableName] = useState<string | null>(null);
  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [deletingPostId, setDeletingPostId] = useState<string | null>(null);

  useEffect(() => {
    const loadNews = async () => {
      setLoading(true);
      setPublishMessage("");
      const { data, error } = await loadNewsFromTable(newsTableName);

      if (error) {
        setPublishMessage(error.message);
        setPublishedPosts([]);
        setLoading(false);
        return;
      }

      const mappedPosts = data
        .map((row) => getPublishedPostFromRow(row))
        .filter((post): post is PublishedPost => post !== null);

      setActiveTableName(newsTableName);
      setPublishedPosts(groupPublishedPosts(mappedPosts));
      setLoading(false);
    };

    loadNews();
  }, []);

  const refreshPublishedPosts = async (preferredTableName?: string | null) => {
    const tableName = preferredTableName ?? newsTableName;
    const { data, error } = await loadNewsFromTable(tableName);

    if (!error) {
      const mappedPosts = data
        .map((row) => getPublishedPostFromRow(row))
        .filter((post): post is PublishedPost => post !== null);

      setPublishedPosts(groupPublishedPosts(mappedPosts));
      setActiveTableName(tableName);
      return true;
    }

    return false;
  };

  const handlePublish = async () => {
    const trimmedTitle = title.trim();
    const trimmedContent = content.trim();

    if (!trimmedTitle || !trimmedContent) {
      setPublishMessage("Please enter both title and updates/news before publishing.");
      return;
    }

    setSaving(true);
    setPublishMessage("");
    const resolvedTableName = activeTableName ?? newsTableName;

    const editingPost =
      editingPostId !== null
        ? publishedPosts.find((post) => post.id === editingPostId) ?? null
        : null;

    let error: { message: string } | null = null;

    if (editingPost) {
      let updateQuery = supabase
        .from(resolvedTableName)
        .update({
          title: trimmedTitle,
          content: trimmedContent,
        })
        .eq("title", editingPost.title)
        .eq("content", editingPost.content);

      if (editingPost.rawPublishedAt) {
        updateQuery = updateQuery.eq("created_at", editingPost.rawPublishedAt);
      } else {
        updateQuery = updateQuery.eq("id", editingPost.id);
      }

      const updateResponse = await updateQuery;
      error = updateResponse.error;
    } else {
      const insertResponse = await supabase.from(resolvedTableName).insert({
        title: trimmedTitle,
        content: trimmedContent,
      });
      error = insertResponse.error;
    }

    if (error) {
      setPublishMessage(error.message);
      setSaving(false);
      return;
    }

    setActiveTableName(resolvedTableName);
    setTitle("");
    setContent("");
    setEditingPostId(null);

    if (editingPostId !== null) {
      setPublishedPosts((currentPosts) =>
        currentPosts.map((post) =>
          post.id === editingPostId
            ? {
                ...post,
                title: trimmedTitle,
                content: trimmedContent,
              }
            : post,
        ),
      );
    } else {
      setPublishedPosts((currentPosts) => [
        {
          id: `local-${Date.now()}`,
          title: trimmedTitle,
          content: trimmedContent,
          rawPublishedAt: new Date().toISOString(),
          recipientCount: 1,
          publishedAt: formatPublishedAt(new Date()),
        },
        ...currentPosts,
      ]);
    }

    const refreshed = await refreshPublishedPosts(resolvedTableName);
    setPublishMessage(
      refreshed
        ? editingPostId !== null
          ? `News updated successfully in ${resolvedTableName}.`
          : `News published successfully to ${resolvedTableName}.`
        : editingPostId !== null
          ? `News updated in ${resolvedTableName}. Refresh list later if needed.`
          : `News saved to ${resolvedTableName}. Refresh list later if needed.`,
    );
    setSaving(false);
  };

  const handleEdit = (post: PublishedPost) => {
    setTitle(post.title);
    setContent(post.content);
    setEditingPostId(post.id);
    setPublishMessage("Edit the title or content, then click publish to update this news item.");
  };

  const handleDelete = async (postId: string) => {
    const confirmed = window.confirm("Do you want to delete this update/news?");
    if (!confirmed) return;

    const resolvedTableName = activeTableName ?? newsTableName;
    const postToDelete = publishedPosts.find((post) => post.id === postId) ?? null;

    setDeletingPostId(postId);

    if (!postToDelete) {
      setPublishMessage("Could not find the selected update/news.");
      setDeletingPostId(null);
      return;
    }

    let deleteQuery = supabase
      .from(resolvedTableName)
      .delete()
      .eq("title", postToDelete.title)
      .eq("content", postToDelete.content);

    if (postToDelete.rawPublishedAt) {
      deleteQuery = deleteQuery.eq("created_at", postToDelete.rawPublishedAt);
    } else {
      deleteQuery = deleteQuery.eq("id", postId);
    }

    const { error } = await deleteQuery;

    if (error) {
      setPublishMessage(error.message);
      setDeletingPostId(null);
      return;
    }

    setPublishedPosts((currentPosts) => currentPosts.filter((post) => post.id !== postId));

    if (editingPostId === postId) {
      setEditingPostId(null);
      setTitle("");
      setContent("");
    }

    await refreshPublishedPosts(resolvedTableName);
    setPublishMessage("Update/news deleted successfully.");
    setDeletingPostId(null);
  };

  return (
    <>
      <header className="rounded-[2rem] border border-slate-200 bg-gradient-to-r from-white via-sky-50 to-cyan-50 p-6 shadow-[0_24px_70px_rgba(15,23,42,0.06)] lg:p-8">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.35em] text-sky-600">
              Post Updates And News
            </p>
            <div className="mt-4 flex items-center gap-4">
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-sky-100 text-sky-700">
                <svg viewBox="0 0 24 24" className="h-7 w-7">
                  <path
                    d="M5 6.5A2.5 2.5 0 0 1 7.5 4H18v11.5A2.5 2.5 0 0 1 15.5 18H7.5A2.5 2.5 0 0 1 5 15.5v-9Zm4 2.5h6M9 12h6M9 15h4"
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
                  Post Updates And News
                </h2>
                <p className="mt-2 max-w-2xl text-sm text-slate-600">
                  Add a title, enter updates/news, and publish important
                  announcements for students.
                </p>
              </div>
            </div>
          </div>
        </div>
      </header>

      <section className="mt-6 grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
        <article className="rounded-3xl border border-slate-200 bg-white p-6 shadow-[0_18px_40px_rgba(15,23,42,0.05)]">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h3 className="text-xl font-semibold text-slate-900">
                Create Post
              </h3>
              <p className="mt-1 text-sm text-slate-500">
                Enter the title and updates/news content, then publish it.
              </p>
            </div>
            <span className="rounded-full bg-sky-100 px-3 py-1 text-xs font-semibold uppercase tracking-[0.24em] text-sky-700">
              Admin
            </span>
          </div>

          <div className="mt-6 space-y-5">
            <div>
              <label
                htmlFor="update-title"
                className="text-sm font-semibold text-slate-700"
              >
                Title
              </label>
              <input
                id="update-title"
                type="text"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Enter update/news title"
                className="mt-2 w-full rounded-2xl border border-slate-200 px-4 py-3 text-slate-800 outline-none transition focus:border-sky-400 focus:ring-4 focus:ring-sky-100"
              />
            </div>

            <div>
              <label
                htmlFor="update-content"
                className="text-sm font-semibold text-slate-700"
              >
                Updates / News
              </label>
              <textarea
                id="update-content"
                value={content}
                onChange={(event) => setContent(event.target.value)}
                placeholder="Enter updates/news details"
                rows={8}
                className="mt-2 w-full rounded-2xl border border-slate-200 px-4 py-3 text-slate-800 outline-none transition focus:border-sky-400 focus:ring-4 focus:ring-sky-100"
              />
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <button
                type="button"
                onClick={handlePublish}
                disabled={saving}
                className="rounded-2xl bg-[#1c67f6] px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-500/20 transition hover:bg-[#1758d0]"
              >
                {saving
                  ? editingPostId !== null
                    ? "Updating..."
                    : "Publishing..."
                  : editingPostId !== null
                    ? "Update Post"
                    : "Publish Updates"}
              </button>
              <p className="text-sm text-slate-500">
                {publishMessage || "Published posts will appear instantly below."}
              </p>
            </div>

            <div className="rounded-2xl bg-slate-50 p-4 text-sm text-slate-600">
              New posts are saved as a single row in the{" "}
              <span className="font-semibold text-slate-900">news</span> table
              (title and content) for your app to display.
            </div>
          </div>
        </article>

        <article className="rounded-3xl border border-slate-200 bg-white p-6 shadow-[0_18px_40px_rgba(15,23,42,0.05)]">
          <h3 className="text-xl font-semibold text-slate-900">
            Publish Summary
          </h3>
          <p className="mt-1 text-sm text-slate-500">
            Current status of updates and news posting.
          </p>

          <div className="mt-6 grid gap-4">
            <div className="rounded-2xl bg-sky-50 p-4">
              <p className="text-sm font-medium text-sky-800">Published Posts</p>
              <p className="mt-2 text-3xl font-bold text-slate-900">
                {publishedPosts.length}
              </p>
            </div>
            <div className="rounded-2xl bg-emerald-50 p-4">
              <p className="text-sm font-medium text-emerald-800">
                Ready To Publish
              </p>
              <p className="mt-2 text-base font-semibold text-slate-900">
                Add title and content, then click publish
              </p>
            </div>
          </div>
        </article>
      </section>

      <section className="mt-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-[0_18px_40px_rgba(15,23,42,0.05)]">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h3 className="text-xl font-semibold text-slate-900">
              Published Updates
            </h3>
            <p className="mt-1 text-sm text-slate-500">
              Recently published updates and news posts.
            </p>
          </div>
        </div>

        <div className="mt-6 space-y-4">
          {loading ? (
            <div className="rounded-2xl bg-slate-50 p-5 text-sm text-slate-500">
              Loading news...
            </div>
          ) : publishedPosts.length > 0 ? (
            publishedPosts.map((post, index) => (
              <article
                key={post.id}
                className="rounded-2xl border border-slate-200 bg-slate-50 p-5"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex items-start gap-4">
                    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-sky-600 text-sm font-semibold text-white">
                      {index + 1}
                    </span>
                    <div>
                      <h4 className="text-lg font-semibold text-slate-900">
                        {post.title}
                      </h4>
                      <p className="mt-2 text-sm leading-6 text-slate-600">
                        {post.content}
                      </p>
                      <div className="mt-4 flex flex-wrap gap-2">
                        <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-700">
                          {post.recipientCount > 1
                            ? `${post.recipientCount} matching rows`
                            : "News"}
                        </span>
                      </div>
                      <div className="mt-4 flex gap-2">
                        <button
                          type="button"
                          onClick={() => handleEdit(post)}
                          className="rounded-full bg-sky-100 px-3 py-1 text-xs font-semibold text-sky-700 transition hover:bg-sky-200"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(post.id)}
                          disabled={deletingPostId === post.id}
                          className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                            deletingPostId === post.id
                              ? "cursor-not-allowed bg-slate-200 text-slate-400"
                              : "bg-rose-100 text-rose-700 hover:bg-rose-200"
                          }`}
                        >
                          {deletingPostId === post.id ? "Deleting..." : "Delete"}
                        </button>
                      </div>
                    </div>
                  </div>
                  <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-slate-500">
                    {post.publishedAt}
                  </span>
                </div>
              </article>
            ))
          ) : (
            <div className="rounded-2xl bg-slate-50 p-5 text-sm text-slate-500">
              No news saved yet.
            </div>
          )}
        </div>
      </section>
    </>
  );
}

import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { AppDispatch, RootState } from "../store";
import { createPost, fetchPosts } from "../redux/postsSlice";

const Posts = () => {
  const dispatch = useDispatch<AppDispatch>();
  const { list, nextCursor, status, error } = useSelector(
    (state: RootState) => state.posts
  );
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [tags, setTags] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    dispatch(fetchPosts());
  }, [dispatch]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setFormError(null);
    const tagList = tags
      .split(",")
      .map((tag) => tag.trim())
      .filter(Boolean);
    const result = await dispatch(
      createPost({ title, content, tags: tagList.length ? tagList : ["general"] })
    );
    if (createPost.fulfilled.match(result)) {
      setTitle("");
      setContent("");
      setTags("");
    } else {
      setFormError(result.error.message ?? "Could not publish");
    }
    setSaving(false);
  };

  return (
    <section className="py-16 bg-white">
      <div className="container mx-auto max-w-3xl">
        <div className="flex items-center justify-between mb-10">
          <h2 className="text-3xl md:text-5xl font-bold tracking-px-n">Posts</h2>
          <Link className="text-indigo-600 font-medium" to="/login">
            Log in
          </Link>
        </div>

        <form onSubmit={submit} className="mb-14 p-6 border border-gray-200 rounded-xl">
          <h3 className="mb-4 text-xl font-semibold">Write a post</h3>
          <input
            className="mb-3 px-4 py-3 w-full border border-gray-300 rounded-lg"
            placeholder="Title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            required
            minLength={3}
          />
          <textarea
            className="mb-3 px-4 py-3 w-full border border-gray-300 rounded-lg"
            placeholder="What do you want to say?"
            rows={4}
            value={content}
            onChange={(event) => setContent(event.target.value)}
          />
          <input
            className="mb-4 px-4 py-3 w-full border border-gray-300 rounded-lg"
            placeholder="Tags, comma separated"
            value={tags}
            onChange={(event) => setTags(event.target.value)}
          />
          {formError && <p className="mb-3 text-red-600">{formError}</p>}
          <button
            className="py-3 px-6 font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg disabled:opacity-60"
            type="submit"
            disabled={saving}
          >
            {saving ? "Publishing..." : "Publish"}
          </button>
        </form>

        {status === "loading" && <p className="text-gray-600">Loading posts...</p>}
        {error && <p className="text-red-600">{error}</p>}
        {status !== "loading" && list.length === 0 && !error && (
          <p className="text-gray-600">No posts yet. Write the first one.</p>
        )}

        <ul className="space-y-6">
          {list.map((post) => (
            <li key={post.id} className="p-6 border border-gray-200 rounded-xl">
              <Link className="text-2xl font-semibold text-gray-900" to={`/posts/${post.id}`}>
                {post.title}
              </Link>
              {post.content && <p className="mt-2 text-gray-600">{post.content}</p>}
              <p className="mt-3 text-sm text-gray-500">
                {post.author ? `by ${post.author.username}` : ""}
                {post.author ? " · " : ""}
                {new Date(post.createdAt).toLocaleDateString()}
              </p>
              <p className="mt-1 text-sm text-gray-400">
                {post.likeCount ?? 0} likes · {post.commentCount ?? 0} comments
              </p>
            </li>
          ))}
        </ul>

        {nextCursor && (
          <button
            className="mt-8 py-3 px-6 font-semibold text-indigo-700 border border-indigo-200 hover:border-indigo-400 rounded-lg disabled:opacity-60"
            onClick={() => dispatch(fetchPosts(nextCursor))}
            disabled={status === "loading"}
          >
            {status === "loading" ? "Loading..." : "Load more"}
          </button>
        )}
      </div>
    </section>
  );
};

export default Posts;

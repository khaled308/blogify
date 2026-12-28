import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { AppDispatch, RootState } from "../store";
import { createComment, fetchComments, fetchPost } from "../redux/postsSlice";

const PostDetail = () => {
  const { id } = useParams();
  const dispatch = useDispatch<AppDispatch>();
  const { current, error } = useSelector((state: RootState) => state.posts);
  const [content, setContent] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (id) dispatch(fetchPost(id));
  }, [dispatch, id]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!id) return;
    setSaving(true);
    setFormError(null);
    const result = await dispatch(createComment({ postId: id, content }));
    if (createComment.fulfilled.match(result)) {
      setContent("");
    } else {
      setFormError(result.error.message ?? "Could not add the comment");
    }
    setSaving(false);
  };

  if (error) return <p className="container mx-auto py-16 text-red-600">{error}</p>;
  if (!current) return <p className="container mx-auto py-16 text-gray-600">Loading...</p>;

  return (
    <section className="py-16 bg-white">
      <div className="container mx-auto max-w-3xl">
        <Link className="text-indigo-600 font-medium" to="/posts">
          Back to posts
        </Link>
        <h1 className="mt-6 mb-3 text-3xl md:text-5xl font-bold tracking-px-n">{current.title}</h1>
        <p className="mb-8 text-sm text-gray-500">
          {current.author ? `by ${current.author.username} · ` : ""}
          {new Date(current.createdAt).toLocaleDateString()}
        </p>
        {current.content && <p className="mb-10 text-lg text-gray-700">{current.content}</p>}

        <h2 className="mb-4 text-2xl font-semibold">
          Comments {current.commentCount ?? current.comments?.length ?? 0}
        </h2>
        <ul className="mb-8 space-y-3">
          {(current.comments ?? []).map((comment) => (
            <li key={comment.id} className="p-4 bg-gray-50 rounded-lg text-gray-700">
              {comment.content}
            </li>
          ))}
          {(current.comments ?? []).length === 0 && (
            <li className="text-gray-500">No comments yet.</li>
          )}
        </ul>

        {current.commentsNextCursor && (
          <button
            className="mb-8 py-2 px-4 text-indigo-700 border border-indigo-200 hover:border-indigo-400 rounded-lg"
            onClick={() =>
              dispatch(
                fetchComments({
                  postId: String(current.id),
                  cursor: current.commentsNextCursor as number,
                })
              )
            }
          >
            Load older comments
          </button>
        )}

        <form onSubmit={submit}>
          <textarea
            className="mb-3 px-4 py-3 w-full border border-gray-300 rounded-lg"
            placeholder="Write a comment"
            rows={3}
            value={content}
            onChange={(event) => setContent(event.target.value)}
            required
            minLength={2}
          />
          {formError && <p className="mb-3 text-red-600">{formError}</p>}
          <button
            className="py-3 px-6 font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg disabled:opacity-60"
            type="submit"
            disabled={saving}
          >
            {saving ? "Posting..." : "Add comment"}
          </button>
        </form>
      </div>
    </section>
  );
};

export default PostDetail;

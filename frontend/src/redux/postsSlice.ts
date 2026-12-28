import { createSlice, createAsyncThunk, PayloadAction } from "@reduxjs/toolkit";
import axios from "../utils/axios";

export interface Comment {
  id: number;
  content: string;
  authorId: number;
  postId: number;
  createdAt: string;
}

export interface Post {
  id: number;
  title: string;
  content: string | null;
  createdAt: string;
  author?: { id: number; username: string };
  tags?: { id: number; name: string }[];
  comments?: Comment[];
  // Counts instead of the rows behind them: the feed answers one page with
  // likeCount/dislikeCount/commentCount.
  likeCount?: number;
  dislikeCount?: number;
  commentCount?: number;
  commentsNextCursor?: number | null;
}

export interface Page {
  posts: Post[];
  nextCursor: number | null;
}

interface PostsState {
  list: Post[];
  nextCursor: number | null;
  current: Post | null;
  status: "idle" | "loading" | "failed";
  error: string | null;
}

const initialState: PostsState = {
  list: [],
  nextCursor: null,
  current: null,
  status: "idle",
  error: null,
};

// Without a cursor this loads the first page; with one it appends the next,
// which is what the "load more" button asks for.
export const fetchPosts = createAsyncThunk(
  "posts/fetchAll",
  async (cursor?: number) => {
    const response = await axios.get("/post", {
      params: cursor ? { cursor } : {},
    });
    return response.data as Page;
  }
);

export const fetchComments = createAsyncThunk(
  "posts/fetchComments",
  async (input: { postId: string; cursor: number }) => {
    const response = await axios.get(`/post/${input.postId}/comments`, {
      params: { cursor: input.cursor },
    });
    return response.data as { comments: Comment[]; nextCursor: number | null };
  }
);

export const fetchPost = createAsyncThunk("posts/fetchOne", async (id: string) => {
  const response = await axios.get(`/post/${id}`);
  return response.data as Post;
});

export const createPost = createAsyncThunk(
  "posts/create",
  async (input: { title: string; content: string; tags: string[] }) => {
    const response = await axios.post("/post", input);
    return response.data as Post;
  }
);

export const createComment = createAsyncThunk(
  "posts/comment",
  async (input: { postId: string; content: string }) => {
    const response = await axios.post(`/post/${input.postId}/comments`, {
      content: input.content,
    });
    return response.data as Comment;
  }
);

const postsSlice = createSlice({
  name: "posts",
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchPosts.pending, (state) => {
        state.status = "loading";
        state.error = null;
      })
      .addCase(fetchPosts.fulfilled, (state, action) => {
        state.status = "idle";
        state.nextCursor = action.payload.nextCursor;
        state.list = action.meta.arg
          ? [...state.list, ...action.payload.posts]
          : action.payload.posts;
      })
      .addCase(fetchPosts.rejected, (state, action) => {
        state.status = "failed";
        state.error = action.error.message || "Could not load posts";
      })
      .addCase(fetchPost.fulfilled, (state, action: PayloadAction<Post>) => {
        state.current = action.payload;
      })
      .addCase(createPost.fulfilled, (state, action: PayloadAction<Post>) => {
        state.list = [action.payload, ...state.list];
      })
      .addCase(createComment.fulfilled, (state, action: PayloadAction<Comment>) => {
        if (state.current && state.current.id === action.payload.postId) {
          state.current.comments = [...(state.current.comments ?? []), action.payload];
          state.current.commentCount = (state.current.commentCount ?? 0) + 1;
        }
      })
      .addCase(fetchComments.fulfilled, (state, action) => {
        if (!state.current) return;
        state.current.comments = [
          ...action.payload.comments,
          ...(state.current.comments ?? []),
        ];
        state.current.commentsNextCursor = action.payload.nextCursor;
      });
  },
});

export default postsSlice.reducer;

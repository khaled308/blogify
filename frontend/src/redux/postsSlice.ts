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
}

interface PostsState {
  list: Post[];
  current: Post | null;
  status: "idle" | "loading" | "failed";
  error: string | null;
}

const initialState: PostsState = {
  list: [],
  current: null,
  status: "idle",
  error: null,
};

export const fetchPosts = createAsyncThunk("posts/fetchAll", async () => {
  const response = await axios.get("/post");
  return response.data as Post[];
});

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
      .addCase(fetchPosts.fulfilled, (state, action: PayloadAction<Post[]>) => {
        state.status = "idle";
        state.list = action.payload;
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
        }
      });
  },
});

export default postsSlice.reducer;

import { configureStore } from "@reduxjs/toolkit";
import authReducer from "./redux/authSlice";
import postsReducer from "./redux/postsSlice";

const store = configureStore({
  reducer: {
    auth: authReducer,
    posts: postsReducer,
  },
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;

export default store;

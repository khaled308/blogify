import { Link } from "react-router-dom";

const Home = () => {
  return (
    <section className="py-24 bg-white">
      <div className="container mx-auto max-w-3xl px-4">
        <p className="mb-4 inline-block py-1 px-3 text-xs font-semibold uppercase tracking-widest text-white bg-indigo-600 rounded-full">
          Blogify
        </p>
        <h1 className="mb-6 text-4xl md:text-6xl font-bold tracking-tight text-gray-900">
          Write a post. Comment on someone else's.
        </h1>
        <p className="mb-10 text-lg text-gray-600">
          A small blogging API and client: accounts, posts, tags, likes and threaded comments, built
          with Express, Prisma and MySQL on the back end and React on the front.
        </p>
        <div className="flex flex-wrap gap-4">
          <Link
            className="py-3 px-6 font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg"
            to="/posts"
          >
            Read the posts
          </Link>
          <Link
            className="py-3 px-6 font-semibold text-indigo-700 border border-indigo-200 hover:border-indigo-400 rounded-lg"
            to="/register"
          >
            Create an account
          </Link>
          <Link
            className="py-3 px-6 font-semibold text-gray-700 border border-gray-200 hover:border-gray-400 rounded-lg"
            to="/login"
          >
            Log in
          </Link>
        </div>
      </div>
    </section>
  );
};

export default Home;

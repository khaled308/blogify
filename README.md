# Blogify

A publishing platform: users, posts, comments that reply to other comments, follows, blocks, likes
and profile views. Express and Prisma on MySQL for the API, React with Vite and Tailwind for the
client.

## What is interesting in it

The schema is the work. Prisma, `backend/prisma/schema.prisma`:

- **Block** has a composite primary key on `(blockerId, blockedId)` and two named relations to
  `User`, so a block is one row per direction and cannot be duplicated.
- **ProfileView** carries a unique constraint on `(viewerId, viewedId, viewedAt)`, which is what
  makes "how many times did this person look at my profile today" answerable.
- **Comment** references itself through `parentId` with cascade rules, so replies are a tree in one
  table rather than a second comments table.
- **Follows**, **Like** and **DisLike** are join tables with composite keys for the same reason.

Nine models in total: User, Follows, Block, ProfileView, Post, Like, DisLike, Comment, Tag.

## Layout

| Path | What is there |
| --- | --- |
| `backend/src/app.ts` | The Express app: middleware, routes, error handlers. Exported so tests drive it without a port |
| `backend/src/index.ts` | The only place that listens |
| `backend/src/routes`, `services`, `schemas` | Auth, post, comment and profile, with zod schemas at the edge |
| `backend/prisma` | The schema and its migration history |
| `frontend/` | React, Vite, Tailwind |

## Running it

```sh
# a MySQL database, then:
cd backend
cp .env.example .env      # DATABASE_URL, JWT_SECRET, mail and Cloudinary settings
npm install
npx prisma migrate deploy
npm run dev
```

```sh
cd frontend && npm install && npm run dev
```

The database behind the hosted demo is a free shared MySQL instance, and its database name predates
this project: it is called `ecommerce_test`. Blogify's tables live there under that name. Nothing
depends on it locally, where you should point `DATABASE_URL` at a database of your own; the name only
matters if you connect to the hosted instance directly.

## Tests

```sh
cd backend
npm test
```

Nine tests with Vitest and Supertest against a real MySQL database, the same engine as production.
Locally, point `DATABASE_URL` at a MySQL you can throw away and run `npx prisma migrate deploy`
first; in CI the database comes from a service container.

They cover: registration sets a cookie and never returns the password, a duplicate email is a
conflict rather than a server error, a malformed email is refused before it reaches the database,
login succeeds with the right password and fails with the wrong one, posts list publicly, creating a
post or a comment without a session is refused, the comments API is actually reachable, and a profile
needs a session.

## Fixed while adding the tests

1. **The comments API was unreachable.** `comment.routes.ts` existed and was exported, but never
   mounted. It is mounted now, both under a post and at `/api/comment`.
2. **CORS was `origin: "*"` with credentials**, which browsers reject: the cookie was dropped and
   every authenticated call from the client failed. The origin is reflected instead.
3. **The auth cookie was written as `Barer <jwt>`**, misspelled. It worked only because the
   middleware split on a space. Both sides now use `Bearer` and one shared parser that also accepts
   a bare JWT.
4. **Duplicate usernames and emails produced a 500.** The uniqueness check in the zod schema is an
   async `refine`, and zod does not await it, so it never fired. The database constraint is now
   translated into a 409.
5. **The app listened at import**, so nothing could be tested without a port. Split into `app.ts`
   and `index.ts`.

## CI

`.github/workflows/ci.yml` starts MySQL, applies the migrations, runs the suite, and builds the
frontend, on every push and pull request.

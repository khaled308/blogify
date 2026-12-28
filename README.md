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
# optional: set REDIS_URL (redis://127.0.0.1:6379) to cache the feed and post pages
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

## Reading the feed

`GET /api/post` answers one page, newest first, and a cursor for the next one:

```json
{ "posts": [ { "id": 420, "title": "...", "likeCount": 12, "dislikeCount": 0, "commentCount": 3 } ],
  "nextCursor": 401 }
```

`?limit=` is capped at 100 (20 by default) and `?cursor=` takes the `nextCursor` of the page before
it. The cursor is a keyset on the primary key, so a page is a range scan and never an offset into a
table other people are writing to. Hidden posts (`visibility = false`) are not in the feed.

The feed used to answer every post with every like and dislike and the username behind each one. It
also used `include: { _count }`, which Prisma compiles into a `LEFT JOIN` against
`SELECT postId, COUNT(*) FROM Like GROUP BY postId`: the whole table, aggregated, on every request.
Counts are now grouped over the ids of the page only.

A post page (`GET /api/post/:id`) answers the newest 50 comments plus `commentCount` and
`commentsNextCursor`; the older ones come from `GET /api/post/:id/comments?cursor=`.

## Caching

The feed's first page and each post page are cached in Redis when `REDIS_URL` is set, and served
from the database when it is not, so the app runs and the tests pass without Redis.

Invalidation is a version key per scope (`feed`, `post:<id>`). A read is stored under
`blogify:<scope>:v<version>:<key>`, and a write increments the scope's version instead of walking the
cache to delete entries: every entry written under the old version becomes unreachable at once and
falls out on its TTL. A dead Redis costs one failed round trip and the request falls through to the
database; it does not fail the request.

## Measured on a real stack

MySQL 8, Redis 7 and the API on the same machine, seeded with 2,000 users, 10,000 posts, 100,000
likes, 20,000 dislikes and 52,000 comments (one post carrying 2,000 comments). Twenty concurrent
clients, fifteen seconds, mixed feed and post-page reads:

| | feed response | p50 | p95 | throughput | MySQL rows read per request |
| --- | --- | --- | --- | --- | --- |
| before | 9.7 MB | 10,912 ms | 15,371 ms | 1.6 req/s, 23 of 40 requests failed | 74,590 |
| paginated, no cache | 9.9 KB | 71 ms | 88 ms | 274 req/s | 2,503 |
| paginated + Redis | 9.9 KB | 4.3 ms | 8.1 ms | 4,009 req/s | 0.8 |

Reproduce it with `backend/bench`: `seed.mjs` fills a throwaway database, `load.mjs` runs the mixed
read load and prints percentiles, and the numbers above come from running the same `load.mjs`
against the code before and after.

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

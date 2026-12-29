# Messenger App

A real-time chat app built on the MERN stack, with an AI friend who streams her replies,
searches your conversation and sets reminders. She runs on a local model, so no API key or
cloud account is needed.

**Live demo: https://messanger-app-o7lv.onrender.com**

Click **Try the demo, no signup** on the login screen. It sleeps when idle, so the first load
can take about a minute, and it starts with fresh sample chats each time it wakes. The AI
friend needs a model, so she is switched off there; run the app locally to talk to her.

Try it locally with no database to set up. From a clone of this repo:

```bash
npm install && npm install --prefix frontend
npm run demo      # then open http://localhost:5001 and click "Try the demo"
```

![Node](https://img.shields.io/badge/Node-22-339933?logo=node.js&logoColor=white)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)
![MongoDB](https://img.shields.io/badge/MongoDB-Atlas-47A248?logo=mongodb&logoColor=white)
![Socket.io](https://img.shields.io/badge/Socket.io-4.8-010101?logo=socket.io&logoColor=white)
[![CI](https://github.com/Farhan-pubRepo/messanger_app/actions/workflows/ci.yml/badge.svg)](https://github.com/Farhan-pubRepo/messanger_app/actions/workflows/ci.yml)

---

## Screenshots

**Chatting with the AI friend**: her reply streams in as a local model writes it, over the
same Socket.io connection as any other message.

![Chatting with Aria, the AI friend](screenshots/03-ai-chat.png)

**Conversations**: last message, unread count and who is online, newest first.

![Conversation list with unread counts](screenshots/02-contacts.png)

<details>
<summary>More screenshots</summary>

**On a phone, in dark mode**

<img src="screenshots/05-phone.png" alt="A conversation on a phone in dark mode" width="320">

**Live search**

![Filtering contacts by typing](screenshots/04-search.png)

**Login**

![Login screen](screenshots/01-login.png)

</details>

---

## What it does

- **Real-time messaging** over Socket.io, in sync across every tab and device you have open
- **Unread counts, read receipts and typing indicators**, all live
- **An AI friend** ("Aria") whose replies stream in as they are written
- **Tool calling**: Aria can search older messages and set reminders she sends you later
- **Messages are never lost**: a failed send stays in the chat with a retry button, and the
  app catches up on anything missed after a dropped connection
- **History in pages** that load as you scroll up, without moving what you are reading
- **Works on a phone**, follows your light or dark setting, usable by keyboard and screen reader

## The AI friend

Aria is an ordinary user record with an `isAI` flag. Messages addressed to her are routed
to a model instead of waiting for a human, and the reply comes back through the same
Socket.io channel every other message uses.

Generation runs **after** the HTTP response is sent, so the sender's UI is never blocked
on the model. If generation fails, the error is delivered as a chat message rather than
surfacing as a 500.

**Streaming.** Both providers stream. The server forwards the text so far at most every
60 ms, so a fast model can't flood the socket. Each update carries the whole text instead of
the newest piece, so one that goes missing is repaired by the next.

**One reply at a time.** If you send three messages while Aria is writing, she doesn't start
three competing replies. They wait, then get one answer that covers all three.

Two providers are supported behind one switch in `.env`:

| `AI_PROVIDER` | Runs on | Cost | Needs |
|---|---|---|---|
| `ollama` *(default)* | a model on your own machine | free | Ollama installed |
| `anthropic` | the Claude API | paid | `ANTHROPIC_API_KEY` |

Both share the same system prompt and conversation-history builder, so switching is a
one-line change and nothing else in the app is aware of which one is active.

### Tool calling

Aria has three tools, defined once in `backend/services/ai.tools.js` as JSON Schema and
converted to each provider's format:

| Tool | What it does |
|---|---|
| `search_past_messages(query)` | Searches this conversation in MongoDB, past the 20 messages Aria sees directly |
| `set_reminder(text, delay_minutes \| remind_at)` | Stores a reminder; Aria sends it as a chat message when it comes due |
| `get_current_time()` | Returns the date and time in `APP_TIMEZONE`, so "tomorrow at 9am" resolves correctly |

Reply generation is a loop: call the model, run any tools it asks for, send the results
back, repeat until it answers in text. The loop is capped at 5 rounds, and the last round
is sent without tools so it always ends in a reply. Tool errors (a time in the past, an
invalid date) go back to the model as results instead of crashing the request, so it can
correct itself or explain the problem.

Reminders are stored in MongoDB and sent by a scheduler that checks every 30 seconds, so
they survive a server restart. Each one is claimed with an atomic `findOneAndUpdate`
before sending, so it can't go out twice, and a failed send is released for the next check.

Example, running on a local model:

```
You:  can you remind me tomorrow at 9am to call the dentist
      → get_current_time()
      → set_reminder(text: "Call the dentist", remind_at: "2026-12-22T09:00:00-08:00")
Aria: I've set a reminder for Tuesday, December 22 at 9:00 AM PST.
```

---

## Running it locally

**Requirements:** Node 20.19+. To keep your data between runs you also need a MongoDB
connection string, and for the AI friend, [Ollama](https://ollama.com).

The quickest way in is `npm run demo`: an in-memory MongoDB with sample conversations that
is wiped when it stops. For the full setup:

```bash
git clone https://github.com/Farhan-pubRepo/messanger_app.git
cd messanger_app
npm install
npm install --prefix frontend
```

Create `.env` in the project root:

```bash
PORT=5001
MONGO_DB_URI=your_mongodb_connection_string
JWT_SECRET=any_long_random_string
NODE_ENV=development

# AI friend: "ollama" (free, local) or "anthropic" (paid API)
AI_PROVIDER=ollama
OLLAMA_MODEL=llama3.1:8b      # any Ollama model that supports tools
APP_TIMEZONE=America/Los_Angeles
# ANTHROPIC_API_KEY=       # only needed when AI_PROVIDER=anthropic
```

> **Port 5001, not 5000.** macOS runs AirPlay Receiver on port 5000, which silently
> answers requests with a 403 and makes the backend look broken. Either use 5001 or turn
> AirPlay Receiver off in System Settings → General → AirDrop & Handoff.

Set up the AI friend (optional):

```bash
ollama pull llama3.1:8b
ollama serve                          # or: brew services start ollama
node backend/seeds/createAIFriend.js  # creates Aria, safe to re-run
```

Start both halves in separate terminals:

```bash
npm run server                # backend on :5001
npm run dev --prefix frontend # frontend on :3000
```

Open **http://localhost:3000** — use `localhost`, not `127.0.0.1`. Vite binds IPv6 here,
so the numeric address gets connection-refused.

## Tests

```bash
npm test                     # server: 50 tests
npm test --prefix frontend   # client state: 11 tests
```

The server tests start the real app against an in-memory MongoDB and talk to it over HTTP
and real sockets. The model is replaced by a small local server that streams like Ollama
does, including crashing halfway through a reply. They cover, among other things:

- a socket with no session, a forged one, or one claiming to be another user
- login and message fields sent as MongoDB operators (`{"$ne": null}`)
- ten "first messages" sent at the same moment ending up in one conversation
- history pages staying exact while new messages arrive
- a reminder being sent exactly once when two servers check at the same time
- `.env` really switching the AI provider, by starting the server from a real `.env`

GitHub Actions runs both suites, the linter and the production build on every push.

---

## Deployment

The backend serves the built frontend, so the app ships as a single service.
`npm run build` installs both halves and builds the client into `frontend/dist`;
`npm start` runs the server, which serves that folder and falls through to
`index.html` for client-side routes.

`render.yaml` is a Render blueprint for the public demo. It starts `npm run start:demo`, which
brings its own in-memory MongoDB, so there is no database to keep alive and every restart is
a clean slate. The server and the database together use about 215 MB, inside the free tier's
512 MB. Ollama can't run there, so Aria says she is switched off unless `AI_PROVIDER` is
`anthropic` and `ANTHROPIC_API_KEY` is set.

To run it on a real database, start it with `npm start`, set the variables listed in
`.env.example`, and seed the demo account once:

```bash
node backend/seeds/createDemoUser.js
```

---

## Project structure

```
backend/
  app.js         routes and middleware, no listening, so tests can import it
  server.js      loads .env, starts listening, connects to MongoDB
  demo.js        the whole app on an in-memory database, also the public demo
  controllers/   auth, message, user request handlers
  middleware/    protectRoute (session check), rateLimit, errors
  models/        User, Message, Conversation, Reminder schemas
  services/      chat.service.js: sending, history pages, unread, read receipts
                 aiReplies.js: Aria's queue, typing signal and streaming
                 ai.service.js: tool loop for both providers
                 ai.tools.js: tool definitions and executor
                 reminder.scheduler.js: sends reminders when due
  socket/        Socket.io server: login, presence, delivery to a user's tabs
  seeds/         createAIFriend.js, createDemoUser.js
  tests/         node:test, against a real server and database
frontend/src/
  utils/chatState.js   every rule for how the chat changes, as pure functions
  zustand/       the store that applies those rules
  hooks/         syncing with the socket, loading, sending, typing
  components/    sidebar and message views
  context/       AuthContext, SocketContext
frontend/tests/  tests for the state rules
```

## API

| Method | Route | Purpose |
|---|---|---|
| `POST` | `/api/auth/signup` | Create an account |
| `POST` | `/api/auth/login` | Log in, sets the session cookie |
| `POST` | `/api/auth/logout` | Clear the cookie |
| `GET` | `/api/users` | Contacts with last message and unread count |
| `GET` | `/api/messages/:id?before=` | One page of a conversation, newest page by default |
| `POST` | `/api/messages/send/:id` | Send a message |
| `POST` | `/api/messages/read/:id` | Mark a conversation as read |

All routes except signup, login and logout require a session cookie. Socket events sent by
the server: `newMessage`, `messagesRead`, `typing`, `aiDraft`, `getOnlineUsers`. The client
sends one: `typing`.

---

## Notes on a few decisions

**The socket checks the session, not what the client says.** The server used to take the user
id from the connection's query string, so anyone who knew an id could connect without logging
in and receive that person's messages. It now reads the same signed httpOnly cookie the HTTP
routes use. The page and the socket share one origin, so no CORS exception is needed either.

**Every message is filed by who it belongs to.** Incoming messages used to be appended to
whichever chat was open, so a message from Bob could show up inside your chat with Ann. The
rules now live in `chatState.js` as plain functions, and that bug is the first test.

**Messages point at their conversation, not the reverse.** Conversations used to hold an array
of every message id, which grows without limit and forces loading the full history. Messages
now carry a `conversationId`, and a page is read straight from an index on it.

**History is paged by message id, not by offset.** With offsets, a message arriving while you
scroll shifts every page and repeats a row.

**Avatars are drawn client-side.** They previously came from a third-party avatar host,
which started returning 502 and took every avatar in the app down with it. They are now
generated from the user's name, so there is nothing external to fail. A real `profilePic`
URL still takes precedence when one is set.

**Socket setup depends on the user id, not the socket object.** An effect that both sets
the socket and depends on it re-runs every time it succeeds, which produces an endless
connect/disconnect cycle. The connection is keyed on `authUser._id` instead.

**Search filters rather than jumps.** It previously used `.find()` and selected the single
first match, so with four contacts named "Doe" only one was ever reachable. The list now
filters live and matches usernames as well as display names.

**Known limits.** Presence and rate limits are held in memory, so running more than one server
would need the Socket.io Redis adapter and a shared store. Anyone with an account can message
anyone else.

---

## Built with

**Backend**: Express, MongoDB/Mongoose, Socket.io, JWT, bcrypt
**Frontend**: React 18, Vite, Zustand, Tailwind + DaisyUI, React Router
**AI**: Ollama (local) or the Anthropic API, with streaming and tool calling
**Testing**: node:test, mongodb-memory-server, GitHub Actions

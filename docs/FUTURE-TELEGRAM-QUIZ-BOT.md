# Future project: Telegram quiz-game bot (CR8)

**Not part of this repository.** No Telegram dependency has been added here. This file only records the idea so
it can become its own project with its own prompt.

## Product

A Telegram bot, unrelated to the website, in the style of Quiz of Kings / Quiz Tour:

1. The bot is added to a group chat.
2. Players press **Ready**. When enough players are ready the game starts.
3. The bot asks IMAT-style questions one by one (Biology, Chemistry, …). Players answer in the chat.
4. At the end the bot announces 1st, 2nd and 3rd place.
5. **Players can submit their own questions.**

## Main components

- **Bot webhook service** (HTTPS webhook, no long polling) with idempotent update handling.
- **Game state machine per group chat**: idle → lobby → question n → reveal → … → podium. Timers survive restarts (state in Redis/Postgres).
- **Question store** with topics, difficulty and usage statistics.
- **User-submitted questions** with a **moderation queue**: submit → pending → approved / rejected, reporting of bad questions, rate limits and a ban list.
- **Scoring** by correctness plus speed; per-game and all-time **leaderboards**.
- **Admin tools** (small web panel or bot commands) for moderators.

## Notes

- Telegram is blocked in Iran, but the target players already use it. The bot server must be **hosted outside Iran**.
- It could later import approved questions from the website's bank through an export (the bank already versions questions and uses stable option ids).
- Keep the bot's questions separate from exam questions: exam questions are secret before an exam, quiz questions are public by nature.

## Open questions

- Who moderates user-submitted questions, and how fast must they respond?
- Question format: text only, or images and formulas too (Telegram renders no LaTeX)?
- Game length (number of questions) and time per question?
- Prizes or rankings that need anti-cheat rules?
- Languages: English only, like the platform?

# Family pilot (Christmas – New Year 2026)

GroupElf runs in one real family group chat over the holidays, with everyone's
consent. We publish **counts only** (no names, no message text, no phone numbers)
in `docs/validation.md` and the README.

## 0. Before you start

- The iMessage path has **not been checked end to end yet** (docs/validation.md §5).
  Run the G1–G5 steps in docs/07 §4 on production first, with your own phone:
  a DM "hi", a group "hello elf", a voice note, "@elf secret santa" then DM "santa".
  If the family is not on iMessage, use the web board's chat instead and say so in the results.
- Decide the start date (the `--since` date for the counts below).
- Set `SUPERMEMORY_API_KEY` on production if you want "@elf remember …" to use Supermemory;
  without it, facts stay in GroupElf's own database only.

## 1. Consent message (send before adding the elf)

Send this yourself, in the family group, **before** GroupElf joins. Only add it if
everyone agrees; anyone can stop it later.

**Tiếng Việt**

> Cả nhà ơi, con/em muốn thử một trợ lý tên GroupElf trong nhóm mình dịp Noel – Tết Tây (đến hết 5/1). Nó giúp ghi wishlist quà, ai trả tiền gì và chia tiền, lịch hẹn, Secret Santa, trên một bảng chung.
> Nó sẽ lưu: tên hiển thị, tin nhắn trong nhóm này (kể cả tin nhắn thoại), wishlist, khoản chi, sự kiện, và vài ghi chú như size hay dị ứng. Khi nó trả lời, AI sẽ đọc tin nhắn đó và vài tin nhắn gần nhất để hiểu ngữ cảnh. Nó không lưu số điện thoại.
> Muốn dừng: nhắn "@elf dừng". Muốn xoá dữ liệu của mình: "@elf xoá tôi".
> Con/em chỉ dùng số liệu đếm (ví dụ "40 tin nhắn, 12 món quà"), không tên, không nội dung. Mọi người đồng ý thì thả ❤️ nha, chưa đồng ý thì mình không thêm.

**English**

> Hi all! I'd like to try a helper called GroupElf in our chat over Christmas and New Year (until Jan 5). It keeps our gift wishlists, who paid for what and the split, plans and Secret Santa on one shared board.
> It stores: display names, the messages in this group (including voice notes), wishlists, expenses, events and a few notes like sizes or allergies. When it answers, an AI reads that message and a few recent ones for context. It never stores phone numbers.
> To pause it: "@elf stop". To erase your data: "@elf forget me".
> I'll only share counts (like "40 messages, 12 gifts"), never names or what anyone wrote. React ❤️ if you're OK with it. If anyone isn't, I won't add it.

Keep a screenshot of the replies as the consent record (don't commit it).

## 2. What happens to the data

| What | Where | Removed by "@elf forget me" |
|---|---|---|
| Message text, voice-note audio and transcripts | Convex (production) | Yes, for that person's messages |
| Wishlist items they added for themselves, facts about them | Convex; facts also in Supermemory if its key is set | Yes, including the Supermemory namespace |
| Expenses they paid | Convex | Amounts stay so others' balances stay right; the payer shows as "Former member" |
| The message and a few recent ones sent to the AI model when the elf answers, voice audio sent to AssemblyAI, links sent to Firecrawl | Those services, for that request | Not by GroupElf; covered by each provider's own retention |
| Errors | Sentry, ids only, never message text | n/a |

"@elf stop" pauses the group: nothing new is stored until "@elf start".

## 3. What we count

`scripts/pilot-stats.ts` prints counts for one group, picked by its board link. It reads
`pilot:stats` (`convex/pilot.ts`), which returns numbers only (tested in `tests/pilot.test.ts`:
no name, text, phone number, sender hash or id in the output).

| Count | Meaning |
|---|---|
| People in the chat / board only / forgotten | Members, by kind |
| Messages stored, by kind | text / audio / image / other |
| Messages handled by the agent, by status | done / ignored / failed |
| Tool calls, and those that returned ok=false | e.g. addWishlistItem 12, addExpense 5 |
| Model errors | Agent runs where the model call failed |
| Median reply time (text, voice) | Message stored → reply ready |
| Voice notes received / transcribed / failed | AssemblyAI outcomes |
| Wishlist items added (by status, with a link) | open / claimed / bought / removed |
| Expenses added / undone | |
| Settle-ups | "who owes whom?" questions (getBalances calls) |
| Events, Secret Santa draws, gift idea lists, Wrapped cards, facts noted | |

Run it (production, from the start date):

```bash
npx vite-node scripts/pilot-stats.ts -- https://group-elf.vercel.app/g/<token> --since 2026-12-23 --prod
npx vite-node scripts/pilot-stats.ts -- <token> --since 2026-12-23 --prod --json   # raw JSON
```

The board link holds the group's share token; keep it out of the repo.

## 4. Reporting

- Paste the table into `docs/validation.md` (new section "Family pilot") with the dates and
  the number of people, and note anything that went wrong (from "Tool calls that returned
  ok=false" and "Model errors").
- Quote what was measured only. If the iMessage path was not used, say the pilot ran on the web chat.
- Ask the family one question at the end ("Would you keep it for next year?") and report the
  count of yes/no, not who said what.

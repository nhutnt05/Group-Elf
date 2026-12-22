// Agent tool contracts (docs/03 §1.3). Zod only — no Mastra import — so the
// default runtime, tests and evals share one definition. The model passes
// STRINGS; code parses amounts (lib/money) and dates (lib/when).
import { z } from "zod";

export const TOOL_SPECS = {
  addWishlistItem: {
    description:
      "Add a gift wish to someone's wishlist. Use when a person says what they or someone else wants (a gift, an item, a link).",
    inputSchema: z.object({
      forMember: z.string().describe('Who the wish is for, as written: "Mom", "mẹ", "Linh". Use "me" for the speaker.'),
      title: z.string().describe('The item, short: "blue scarf", "Lego set". Keep the user\'s language.'),
      notes: z.string().optional().describe('Size, colour, details: "size M".'),
      budgetText: z
        .string()
        .optional()
        .describe('Budget copied EXACTLY as written, e.g. "50 bucks", "500k", "dưới 1tr". Never convert or invent.'),
      url: z.string().optional().describe("Product link if the message has one."),
    }),
  },
  claimItem: {
    description: "The speaker says they will buy (claim) an item from someone's wishlist.",
    inputSchema: z.object({
      itemTitle: z.string().describe("The wished item, as written."),
      forMember: z.string().describe("Whose wishlist it is on."),
    }),
  },
  getWishlist: {
    description:
      'Read out what is on someone\'s wishlist: "what\'s on Mom\'s wishlist?", "Linh muốn gì?", "what does Dad want?". Read only; never says what is claimed.',
    inputSchema: z.object({
      forMember: z.string().describe('Whose wishlist, as written: "Mom", "mẹ", "Linh". Use "me" for the speaker.'),
    }),
  },
  addExpense: {
    description: "Record money someone paid for the group (food, gifts, tickets, travel).",
    inputSchema: z.object({
      amountText: z
        .string()
        .describe('The amount copied EXACTLY as written: "1tr2", "500k", "$45", "200.000đ". Never calculate or convert.'),
      description: z.string().describe('What it was for: "turkey", "gà tây". Keep the user\'s language.'),
      paidBy: z.string().optional().describe("Who paid, only if it is not the speaker."),
      splitAmong: z.array(z.string()).optional().describe("Names to split between, only if the message says so. Omit = everyone."),
    }),
  },
  getBalances: {
    description: "Show who owes whom (settle up).",
    inputSchema: z.object({}),
  },
  undoLastExpense: {
    description: "Remove the speaker's most recent expense (they say it was wrong).",
    inputSchema: z.object({}),
  },
  addEvent: {
    description: "Save a family event (dinner, party, trip) with a date.",
    inputSchema: z.object({
      title: z.string().describe('The event: "Christmas dinner", "tiệc Noel". Keep the user\'s language.'),
      whenText: z
        .string()
        .describe(
          'The date/time IN ENGLISH, translated from the message without computing a date: "next Saturday 7pm", "Dec 24 7pm", "tomorrow 6pm".',
        ),
      location: z.string().optional().describe("Where, if said."),
    }),
  },
  startSecretSanta: {
    description:
      "Draw Secret Santa for the group (who gives a gift to whom). Use when someone asks to start/draw/run Secret Santa. Code draws and tells each person privately.",
    inputSchema: z.object({
      budgetText: z.string().optional().describe('Gift budget copied EXACTLY as written: "500k", "$30". Never convert or invent.'),
      participants: z
        .array(z.string())
        .optional()
        .describe("Names of who plays, only if the message lists them. Omit = everyone in the chat."),
      exclude: z
        .array(z.array(z.string()))
        .optional()
        .describe('Pairs who must not draw each other, e.g. couples: [["Mom","Dad"]]. Only if said.'),
      redraw: z.boolean().optional().describe("true only if they explicitly ask to redraw / draw again."),
    }),
  },
  suggestGifts: {
    description:
      'Find 3 real gift ideas with real shop prices for someone, e.g. "ideas for Linh under 500k", "gợi ý quà cho mẹ dưới 300k". Code searches shops and sends the list itself.',
    inputSchema: z.object({
      forMember: z.string().describe("Who the gift is for, as said (name, \"mom\", \"mẹ\")."),
      budgetText: z.string().optional().describe('Budget copied EXACTLY as written: "500k", "$40". Never convert or invent.'),
      hint: z.string().optional().describe('What kind of gift, only if said: "books", "đồ chơi", "headphones".'),
    }),
  },
  addSuggestedGift: {
    description:
      'Put one idea from the last gift-ideas list on the wishlist: "@elf add 2", "thêm số 1", "lấy cái thứ 3". Only after a list of numbered ideas.',
    inputSchema: z.object({ ideaNumber: z.number().int().describe("The idea's number in the list, 1-based.") }),
  },
  rememberFact: {
    description:
      'Remember a lasting fact about a family member: size, allergy, diet, likes or dislikes. "@elf remember Mom is allergic to wool", "nhớ giúp bố mặc size L", "Linh loves jazz, note that". Not for gift wishes (addWishlistItem).',
    inputSchema: z.object({
      aboutMember: z.string().describe('Who the fact is about, as written: "Mom", "mẹ", "Linh". Use "me" for the speaker.'),
      fact: z.string().describe('The fact, short, in the user\'s language: "allergic to wool", "mặc size L", "loves jazz".'),
    }),
  },
  recallFacts: {
    description:
      'Say what GroupElf knows about a member (sizes, allergies, likes): "what size does Dad wear?", "mẹ có dị ứng gì không?", "what do you know about Linh?".',
    inputSchema: z.object({
      aboutMember: z.string().describe('Who, as written: "Dad", "bố", "Linh". Use "me" for the speaker.'),
      topic: z.string().optional().describe('What about them, only if asked: "size", "allergies", "dị ứng".'),
    }),
  },
  wrapItUp: {
    description:
      'Make the festive "Family Wrapped" card (season recap image with gifts, money and plans) on the board. Use for "wrap it up", "wrapped", "tổng kết", "làm thiệp tổng kết". Code counts the numbers.',
    inputSchema: z.object({}),
  },
  none: {
    description: "Nothing to do: chatter, jokes, questions not for GroupElf. In a group chat you then stay silent.",
    inputSchema: z.object({ reason: z.string().describe("Why no action, a few words.") }),
  },
} as const;

export type ToolName = keyof typeof TOOL_SPECS;
export type ToolArgs<N extends ToolName> = z.infer<(typeof TOOL_SPECS)[N]["inputSchema"]>;
export const TOOL_NAMES = Object.keys(TOOL_SPECS) as ToolName[];

const squash = (s: string) =>
  s.normalize("NFC").toLowerCase().replace(/\s+/g, "");

/**
 * Money guard (docs/03 §1.5 "100% no money invented"): an amount the model
 * passes must appear in what the person actually said.
 */
export function quotedFrom(fragment: string, source: string): boolean {
  const f = squash(fragment);
  return f.length > 0 && squash(source).includes(f);
}

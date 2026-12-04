// More or Fewer CARDS (game 20): the rules live in games/overunder/ (one home, shared with the page):
// cards.js (the card recipe, S-1..S-4) and cards-resolve.js (turning one hour's answers into scored cards).
export * from "../overunder/cards.js";
export { resolveCards, fileHourOf, BLOCKS_PER_FILE_HOUR } from "../overunder/cards-resolve.js";

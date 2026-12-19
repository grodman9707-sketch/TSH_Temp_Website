// Unit tests for DartCounter stat calculations. Run: `node server/dartcounterStats.test.js`
import { aggregateMatchStats, legWinsFromDetail, statsFromMatchDetail } from "./dartcounterStats.js";

let failures = 0;
function check(name, cond) {
  if (cond) console.log(`  ok  - ${name}`);
  else {
    failures += 1;
    console.error(`  FAIL - ${name}`);
  }
}

const detail = {
  settings: { start_score: 501 },
  legs: [
    {
      users: [
        {
          user_id: 42,
          legs_won: 1,
          turns: [
            {
              total_score: 180,
              remaining: 321,
              throws: [
                { number: 20, multiplier: 3 },
                { number: 20, multiplier: 3 },
                { number: 20, multiplier: 3 },
              ],
            },
            {
              total_score: 180,
              remaining: 141,
              throws: [
                { number: 20, multiplier: 3 },
                { number: 20, multiplier: 3 },
                { number: 20, multiplier: 3 },
              ],
            },
            {
              total_score: 141,
              remaining: 0,
              throws: [
                { number: 20, multiplier: 3 },
                { number: 19, multiplier: 3 },
                { number: 12, multiplier: 2 },
              ],
            },
          ],
        },
        { user_id: 99, legs_won: 0, turns: [{ total_score: 100, remaining: 401, throws: [] }] },
      ],
    },
  ],
};

const stats = statsFromMatchDetail(detail, 42);
check("counts 180s", stats.oneEighties === 2);
check("counts 140+", stats.scores140 === 3);
check("counts 100+", stats.scores100 === 3);
check("first-9 average uses first three turns", Math.abs(stats.firstNineAvg - 167) < 0.001);
check("highest score", stats.highestScore === 180);
check("checkout attempt when remaining before turn is 141", stats.checkoutAttempts === 1);
check("checkout hit when remaining becomes 0", stats.checkoutHits === 1);
check("checkout value is score before the turn", stats.checkoutValues[0] === 141);
check("heatmap uses number_multiplier", stats.heatmap["20_3"] === 7 && stats.heatmap["19_3"] === 1 && stats.heatmap["12_2"] === 1);
check("legs won from the player row", stats.legsWon === 1);
check("3-dart average is total scored / darts * 3", Math.abs(stats.threeDartAvg - (501 / 9) * 3) < 0.001);
check("ignores the opponent", stats.scores100 === 3);

const other = statsFromMatchDetail(detail, "42");
check("matches string and numeric DartCounter user ids", other.oneEighties === 2);

const empty = statsFromMatchDetail({ settings: { start_score: 501 }, legs: [] }, 42);
check("empty match is zeroed", empty.oneEighties === 0 && empty.threeDartAvg === 0);

const combined = aggregateMatchStats([{ stats }, { stats }]);
check("aggregate sums 180s", combined.oneEighties === 4);
check("aggregate keeps max highest score", combined.highestScore === 180);

const apiDetail = {
  users: [
    { id: 11, user_id: 42, total_score_legs: 5, result: "won" },
    { id: 12, user_id: 99, total_score_legs: 3, result: "lost" },
  ],
  legs: [
    {
      winner_id: 11,
      turns: [{ match_user_id: 11, total_score: 141, remaining_score: 0, throws: [] }],
    },
  ],
};
check("reads DartCounter total_score_legs", legWinsFromDetail(apiDetail, 42) === 5 && legWinsFromDetail(apiDetail, 99) === 3);
check("reads remaining_score when totalling a checkout", statsFromMatchDetail({
  settings: { start_score: 501 },
  legs: [{
    users: [{
      user_id: 42,
      turns: [
        { total_score: 461, remaining_score: 40, throws: [] },
        { total_score: 40, remaining_score: 0, throws: [{ number: 20, multiplier: 2 }] },
      ],
    }],
  }],
}, 42).checkoutHits === 1);

if (failures) {
  console.error(`${failures} dartcounter stats test(s) failed`);
  process.exit(1);
}
console.log("dartcounter stats tests passed");

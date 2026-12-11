// The match results shown in the mockup, in grid order (same as scenarios.py, which capture.py uses
// to write the scores into the title bars of the backdrops).
export const SCENARIOS = {
  grid4: [
    { winner: "A", A: 6, B: 3 },                              // Blue wins on time
    { winner: "B", A: 0, B: 9, wiped: "A" },                  // Red wins, Blue lost every building
    { winner: "A", A: 4, B: 4, sA: 142, sB: 97 },             // a tie on buildings, soldiers decide
    { winner: null, A: 4, B: 4 },                             // a draw
  ],
  grid2: [
    { winner: "B", A: 3, B: 6 },                              // Red wins on time
    { winner: "A", A: 4, B: 4, sA: 118, sB: 86 },             // a tie on buildings, Blue wins on soldiers
  ],
};

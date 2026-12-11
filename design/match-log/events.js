// Demo events for the match-log mockups. Names, heroes and teams come from a real demo round
// (tools/demo.py), task titles from server/tasks.py, building names from Match.label() in server/game.py.
// t is in seconds from the start of the clip (negative: it happened before the clip starts, so the
// log is not empty on the first frame). The match clock shows CLOCK0 seconds left at t = 0.
//
// Each event is what the server would send after the change (see notes.md):
//   kind  one of the kinds in RULES (log.js)
//   team  "A" Blue, "B" Red, or null
//   pid   the student who did it (hero icon and name), or null
//   pid2  the other student, for duels
//   name  the coloured first word when there is no pid ("Red", "Clash")
//   msg   the rest of the line
//   icon  for lines without a pid: "castle", "tower", "clash"

export const CLOCK0 = 800;            // 13:20 left at t = 0

export const PLAYERS = {
  // the opened match on the projector (R1M1)
  D02: { name: "Bek Demo", hero: "torch", team: "A" },
  D09: { name: "Timur Demo", hero: "pawn_axe", team: "A" },
  D10: { name: "Aisha Demo", hero: "pawn_hammer", team: "A" },
  D03: { name: "Dana Demo", hero: "warrior", team: "B" },
  D08: { name: "Saule Demo", hero: "tnt", team: "B" },
  D11: { name: "Daulet Demo", hero: "torch", team: "B" },
  // the student's match (R1M2): Alma Demo plays for Red
  D01: { name: "Alma Demo", hero: "pawn_hammer", team: "B" },
  D05: { name: "Zhan Demo", hero: "lancer", team: "B" },
  D06: { name: "Kira Demo", hero: "barrel", team: "B" },
  D04: { name: "Erlan Demo", hero: "monk", team: "A" },
  D07: { name: "Nurlan Demo", hero: "pawn_knife", team: "A" },
  D12: { name: "Mira Demo", hero: "warrior", team: "A" },
};

const P = (pid) => ({ pid, team: PLAYERS[pid].team });

// ------------------------------------------------------------------ the opened match (teacher)
export const TEACHER = [
  { t: -31, kind: "capture", ...P("D08"), msg: "captured the Archery range from Blue" },
  { t: -28, kind: "capture", ...P("D09"), msg: "captured Red's messages server" },
  { t: -25, kind: "poach", ...P("D02"), msg: "poached GET /rooms/search for Blue: +30 soldiers" },
  { t: -22, kind: "step_up", ...P("D02"), msg: "steps up for Blue" },
  { t: -21.5, kind: "step_up", ...P("D03"), msg: "steps up for Red" },
  { t: -21, kind: "duel_start", ...P("D02"), pid2: "D03", team: null, msg: "duels Dana Demo, first to 3" },
  { t: -19, kind: "build", ...P("D08"), msg: "built GET /rooms/{room_id}/messages: +10/min" },
  { t: -17, kind: "took", ...P("D08"), msg: "took GET /rooms/{room_id}/messages/latest" },
  { t: -14, kind: "build", ...P("D09"), msg: "built POST /rooms: +15/min" },
  { t: -12, kind: "took", ...P("D09"), msg: "took GET /users/{user_id}" },
  { t: -9, kind: "fail", ...P("D10"), msg: "500 on GET /rooms/{room_id}/messages. Blue's messages server is down for 15 s" },
  { t: -5, kind: "build", ...P("D11"), msg: "built GET /rooms: +10/min" },
  { t: -3, kind: "took", ...P("D11"), msg: "took DELETE /rooms/{room_id}" },
  { t: 2.5, kind: "capture", ...P("D08"), msg: "solved \"Status families\" and took the Barracks" },
  { t: 4.5, kind: "took", ...P("D10"), msg: "took GET /rooms/{room_id}/messages" },
  { t: 7.0, kind: "duel_win", ...P("D02"), pid2: "D03", msg: "won the duel 3:1 against Dana Demo. 24 Blue soldiers march on" },
  { t: 8.5, kind: "build", ...P("D02"), msg: "built GET /users: +10/min" },
  { t: 9.5, kind: "timeout", ...P("D03"), msg: "ran out of time on GET /users/me" },
  { t: 9.7, kind: "poach_open", team: "A", name: "Blue", icon: "tower", msg: "can poach GET /users/me for 60 s" },
  { t: 11.0, kind: "capture", ...P("D09"), msg: "passed the exam and took the Exam tower" },
  { t: 12.4, kind: "took", ...P("D09"), msg: "is poaching GET /users/me" },
  { t: 13.6, kind: "fortress", team: "B", name: "Red", icon: "castle", msg: "completed the rooms service: the server is a fortress" },
  { t: 15.0, kind: "clash", team: "A", name: "Clash", icon: "clash", msg: "Blue 14, Red 6 on the road. 8 Blue soldiers march on" },
  { t: 16.4, kind: "capture", ...P("D11"), msg: "captured Blue's users server" },
  { t: 17.2, kind: "took", ...P("D03"), msg: "took GET /users/{user_id}" },
];

// ------------------------------------------------------------------ the student's match (Alma Demo, Red)
export const ME = "D01";
export const STUDENT = [
  { t: -27, kind: "capture", ...P("D12"), msg: "solved \"Squeeze the spaces\" and took the Archery range" },
  { t: -22, kind: "build", ...P("D01"), msg: "built Auth foundation: +15/min" },
  { t: -18, kind: "took", ...P("D05"), msg: "took Messages foundation" },
  { t: -15, kind: "capture", ...P("D06"), msg: "solved \"Status families\" and took the Barracks" },
  { t: -12, kind: "took", ...P("D12"), msg: "took GET /users" },
  { t: -10, kind: "took", ...P("D06"), msg: "took GET /users" },
  { t: -6, kind: "build", ...P("D04"), msg: "built GET /rooms/{room_id}/messages: +10/min" },
  { t: -4, kind: "took", ...P("D01"), msg: "took POST /rooms" },
  { t: 1.0, kind: "fail", ...P("D07"), msg: "500 on DELETE /rooms/{room_id}. Blue's rooms server is down for 15 s" },
  { t: 2.5, kind: "build", ...P("D05"), msg: "built Messages foundation: +15/min" },
  { t: 4.0, kind: "timeout", ...P("D04"), msg: "ran out of time on GET /users/me" },
  { t: 4.1, kind: "poach_open", team: "B", name: "Red", icon: "tower", msg: "can poach GET /users/me for 60 s" },
  { t: 5.5, kind: "build", ...P("D06"), msg: "built GET /users: +10/min" },
  { t: 6.8, kind: "took", ...P("D06"), msg: "is poaching GET /users/me" },
  { t: 8.0, kind: "capture", ...P("D04"), msg: "passed the exam and took the Exam tower" },
  { t: 9.5, kind: "build", ...P("D01"), msg: "built POST /rooms: +15/min" },
  { t: 10.8, kind: "took", ...P("D01"), msg: "took GET /rooms/search" },
  { t: 12.0, kind: "step_up", ...P("D01"), msg: "steps up for Red" },
  { t: 12.2, kind: "step_up", ...P("D12"), msg: "steps up for Blue" },
  { t: 12.4, kind: "duel_start", ...P("D01"), pid2: "D12", team: "B", msg: "duels Mira Demo, first to 3" },
  { t: 13.5, kind: "capture", ...P("D05"), msg: "captured Blue's users server" },
  { t: 15.5, kind: "build", ...P("D12"), msg: "built GET /rooms: +10/min" },
  { t: 16.0, kind: "poach", ...P("D06"), msg: "poached GET /users/me for Red: +30 soldiers" },
  { t: 17.0, kind: "took", ...P("D05"), msg: "took GET /rooms/{room_id}/messages" },
];

// ------------------------------------------------------------------ the grid of four matches (another demo round)
const G = {
  "g:D06": ["Kira Demo", "pawn_knife", "A"], "g:D11": ["Daulet Demo", "pawn_axe", "A"], "g:D22": ["Togzhan Demo", "archer", "A"],
  "g:D03": ["Dana Demo", "lancer", "B"], "g:D14": ["Leila Demo", "monk", "B"], "g:D19": ["Yerbol Demo", "torch", "B"],
  "g:D04": ["Erlan Demo", "pawn_knife", "A"], "g:D13": ["Arman Demo", "pawn_axe", "A"], "g:D20": ["Madina Demo", "barrel", "A"],
  "g:D01": ["Alma Demo", "barrel", "B"], "g:D16": ["Gaukhar Demo", "pawn_knife", "B"], "g:D17": ["Ilyas Demo", "monk", "B"],
  "g:D05": ["Zhan Demo", "tnt", "A"], "g:D12": ["Mira Demo", "monk", "A"], "g:D21": ["Sanzhar Demo", "pawn_hammer", "A"],
  "g:D07": ["Nurlan Demo", "pawn_pickaxe", "B"], "g:D10": ["Aisha Demo", "pawn_knife", "B"], "g:D23": ["Olzhas Demo", "barrel", "B"],
  "g:D02": ["Bek Demo", "pawn_pickaxe", "A"], "g:D15": ["Ruslan Demo", "archer", "A"], "g:D18": ["Asel Demo", "pawn_knife", "A"],
  "g:D08": ["Saule Demo", "lancer", "B"], "g:D09": ["Timur Demo", "torch", "B"], "g:D24": ["Zarina Demo", "warrior", "B"],
};
for (const [k, [name, hero, team]] of Object.entries(G)) PLAYERS[k] = { name, hero, team };

// Small events are left out here: the grid only ever shows big ones.
export const GRID = [
  [ // R1M1
    { t: -24, kind: "fail", ...P("g:D06"), msg: "500 on Messages foundation. Blue's messages server is down for 15 s" },
    { t: 3.0, kind: "capture", ...P("g:D19"), msg: "captured the Archery range from Blue" },
    { t: 12.5, kind: "duel_win", ...P("g:D22"), pid2: "g:D03", msg: "won the duel 3:2 against Dana Demo" },
  ],
  [ // R1M2
    { t: -12, kind: "capture", ...P("g:D20"), msg: "solved \"Digital root\" and took the Barracks" },
    { t: 6.5, kind: "fortress", team: "A", name: "Blue", icon: "castle", msg: "completed the users service: fortress" },
  ],
  [ // R1M3
    { t: -27, kind: "capture", ...P("g:D10"), msg: "passed the exam and took the Exam tower" },
    { t: 9.0, kind: "poach", ...P("g:D12"), msg: "poached GET /rooms for Blue: +30 soldiers" },
  ],
  [ // R1M4
    { t: -6, kind: "clash", team: "B", name: "Clash", icon: "clash", msg: "Blue 18, Red 22 on the road. 4 Red soldiers march on" },
    { t: 1.5, kind: "capture", ...P("g:D09"), msg: "captured Blue's messages server" },
    { t: 15.0, kind: "capture", ...P("g:D15"), msg: "solved \"Second largest\" and took the Archery range" },
  ],
];

// ------------------------------------------------------------------ the same student view for a Blue student
// Bek Demo plays for Blue in another demo round. Each line of STUDENT is mirrored onto that match:
// the same events with the teams swapped, so Blue and Red can be compared frame by frame.
export const ME_BLUE = "b:D02";
const B = {
  "b:D02": ["Bek Demo", "lancer", "A"], "b:D03": ["Dana Demo", "warrior", "A"], "b:D07": ["Nurlan Demo", "pawn_knife", "A"],
  "b:D09": ["Timur Demo", "pawn_knife", "B"], "b:D12": ["Mira Demo", "pawn_axe", "B"], "b:D05": ["Zhan Demo", "lancer", "B"],
};
for (const [k, [name, hero, team]] of Object.entries(B)) PLAYERS[k] = { name, hero, team };
const ROLE = { D01: "b:D02", D05: "b:D03", D06: "b:D07", D04: "b:D09", D07: "b:D12", D12: "b:D05" };
const swapTeam = (k) => (k === "A" ? "B" : k === "B" ? "A" : k);
const swapText = (s) => s.replace(/\b(Blue|Red)\b/g, (w) => (w === "Blue" ? "Red" : "Blue"))
  .replace(/\b(Alma|Zhan|Kira|Erlan|Nurlan|Mira) Demo\b/g, (w) => PLAYERS[ROLE[Object.keys(ROLE).find((k) => PLAYERS[k].name === w)]].name);
export const STUDENT_BLUE = STUDENT.map((e) => ({
  ...e, team: swapTeam(e.team), pid: e.pid && ROLE[e.pid], pid2: e.pid2 && ROLE[e.pid2],
  name: e.name && swapText(e.name), msg: swapText(e.msg),
}));

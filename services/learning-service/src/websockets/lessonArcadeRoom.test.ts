import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import jwt from "jsonwebtoken";
import { Server } from "socket.io";
import { io as connect, type Socket } from "socket.io-client";
import { afterEach, expect, it, vi } from "vitest";
import { toLessonGameResult } from "../../../../apps/student-liff/src/lib/games/lessonGameResult";
import { getArcadeRoundDuration } from "../../../../packages/lesson-arcade/src/contracts";
import { createDragonFlight, dragonChoices, dragonResult, stepDragonFlight } from "../../../../packages/lesson-arcade/src/dragon-flight/model";
import { nextPotionWord, potionResult, preparePotion, reducePotion } from "../../../../packages/lesson-arcade/src/potion-rush/model";
import { createWizardRound, stepWizard, wizardResult } from "../../../../packages/lesson-arcade/src/wizard-vs-zombie/model";
import { lessonSessionService, SENTENCE_GAME_PHASE, VOCABULARY_GAME_PHASE, type GamePhaseState } from "../services/LessonSessionService";
import { persistAnswer } from "../services/SessionDBWriter";
import { setupLessonSocket } from "./lessonHandler";

vi.mock("@tutor-advantage/database", () => ({
  prisma: {
    user: {
      findUnique: async ({ where }: { where: { userId: string } }) => ({
        userId: where.userId,
        role: where.userId === "arcade-tutor" ? "TUTOR" : "STUDENT",
        isActive: true,
      }),
    },
    enrollment: { findFirst: async () => ({ enrollmentId: "isolated-test-enrollment" }) },
  },
}));

vi.mock("../services/SessionDBWriter", () => ({
  getActiveSessionLock: async () => null,
  persistSessionParticipant: async () => undefined,
  persistAnswer: vi.fn(),
}));
vi.mock("../services/ReadingAdvantageDB", () => ({ getArticleDetails: vi.fn() }));
vi.mock("./assessmentHandler", () => ({ setupAssessmentSocket: () => undefined }));

const sockets: Socket[] = [];
let io: Server | undefined;
const TEST_SECRET = "isolated-arcade-room-test-signing-key";
const sentences = ["We started a long journey", "The dragon flew over the forest"];

afterEach(async () => {
  lessonSessionService.resetForTest();
  for (const socket of sockets.splice(0)) socket.disconnect();
  await io?.close();
  vi.unstubAllEnvs();
  vi.mocked(persistAnswer).mockClear();
});

function nextEvent<T>(socket: Socket, name: string, matches: (value: T) => boolean = () => true) {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(name, receive);
      reject(new Error(`Timed out waiting for ${name}`));
    }, 2_000);
    function receive(value: T) {
      if (!matches(value)) return;
      clearTimeout(timer);
      socket.off(name, receive);
      resolve(value);
    }
    socket.on(name, receive);
  });
}

type GameUpdate = { gameState: GamePhaseState };

function nextState(socket: Socket, status: GamePhaseState["status"]) {
  return nextEvent<GameUpdate>(socket, "game_state_changed", ({ gameState }) => gameState.status === status);
}

function playPotion(seed: number, servedAt: number, wordsAnswered: number) {
  let model = preparePotion(sentences.map((term) => ({ term })), seed, 0);
  const firstOrder = model.order!;
  for (let position = 0; position < firstOrder.words.length; position++) {
    model = reducePotion(model, { type: "word", id: nextPotionWord(model)!, orderId: firstOrder.id, at: 600 * (position + 1) });
  }
  model = reducePotion(model, { type: "serve", orderId: firstOrder.id, at: servedAt });
  model = reducePotion(model, { type: "tick", at: servedAt + 900 });
  const secondOrder = model.order!;
  for (let word = firstOrder.words.length; word < wordsAnswered; word++) {
    model = reducePotion(model, { type: "word", id: nextPotionWord(model)!, orderId: secondOrder.id, at: servedAt + 1_000 + 200 * word });
  }
  return { gameId: "potion-rush", ...toLessonGameResult(potionResult(model, 12_000), 12_000) };
}

async function openArcadeRoom(phase: number, articleData: Parameters<typeof lessonSessionService.createSession>[3]) {
  vi.stubEnv("JWT_SECRET", TEST_SECRET);
  const http = createServer();
  io = new Server(http);
  setupLessonSocket(io);
  await new Promise<void>((resolve) => http.listen(0, "127.0.0.1", resolve));
  const address = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;

  const open = async (userId: string, role: "TUTOR" | "STUDENT") => {
    const token = jwt.sign({ userId, role, tokenType: "lesson-socket" }, TEST_SECRET, {
      audience: "lesson-socket",
      issuer: "identity-service",
    });
    const socket = connect(address, { auth: { token }, autoConnect: false, reconnection: false, transports: ["websocket"], forceNew: true });
    sockets.push(socket);
    const connected = nextEvent(socket, "connect");
    socket.connect();
    await connected;
    return socket;
  };

  const tutor = await open("arcade-tutor", "TUTOR");
  const classId = "isolated-arcade-class";
  const session = lessonSessionService.createSession("arcade-tutor", tutor.id!, "arcade-fixture", articleData, classId);
  const { sessionId } = session;
  lessonSessionService.setPhase(sessionId, phase);
  await io.sockets.sockets.get(tutor.id!)?.join(sessionId);

  const join = async (userId: string) => {
    const socket = await open(userId, "STUDENT");
    const joined = nextEvent<GameUpdate & { hasAnswered: boolean }>(socket, "join_success");
    socket.emit("join_class", { classId, name: userId });
    return { socket, state: await joined };
  };
  return { tutor, sessionId, join };
}

it("runs a Potion Rush class with a tutor and two students through late join, reconnect and ranked results", async () => {
  const { tutor, sessionId, join } = await openArcadeRoom(SENTENCE_GAME_PHASE, { sentences });
  const first = await join("arcade-first");
  const voting = nextState(first.socket, "voting");
  tutor.emit("start_game_vote", { sessionId, phase: SENTENCE_GAME_PHASE });
  await voting;
  const vote = nextEvent<GameUpdate>(tutor, "game_votes_updated");
  first.socket.emit("submit_game_vote", { sessionId, gameId: "potion-rush" });
  expect((await vote).gameState.votes).toEqual({ "arcade-first": "potion-rush" });

  const ready = nextState(tutor, "ready");
  tutor.emit("lock_game_vote", { sessionId });
  expect((await ready).gameState.selectedGameId).toBe("potion-rush");
  const demo = nextState(first.socket, "teacher_demo");
  tutor.emit("start_game_intro", { sessionId, teacherDemoEnabled: true, tutorialEnabled: true });
  await demo;
  const tutorial = nextState(first.socket, "tutorial");
  tutor.emit("advance_game_intro", { sessionId });
  await tutorial;
  const countdown = nextState(first.socket, "countdown");
  const playing = nextState(first.socket, "playing");
  tutor.emit("advance_game_intro", { sessionId, durationMs: 30 });
  await countdown;
  const started = (await playing).gameState.playingStartedAt;
  expect(started).toBeTypeOf("number");

  const late = await join("arcade-late");
  expect(late.state.gameState).toMatchObject({ status: "playing", playingStartedAt: started });
  const ended = nextEvent<GameUpdate>(late.socket, "game_results_updated");
  tutor.emit("end_game", { sessionId });
  expect((await ended).gameState).toMatchObject({ status: "results", results: {} });

  const firstResult = playPotion(started!, 8_000, 10);
  expect(firstResult.potionRush).toEqual({ served: 1, serviceMs: 8_000 });
  const accepted = nextEvent<GameUpdate>(tutor, "game_results_updated");
  first.socket.emit("submit_game_result", { sessionId, result: firstResult });
  expect((await accepted).gameState.status).toBe("results");
  first.socket.disconnect();
  const rejoined = await join("arcade-first");
  expect(rejoined.state.hasAnswered).toBe(true);
  expect(rejoined.state.gameState.results["arcade-first"].score).toBe(10);

  const duplicate = nextEvent<GameUpdate>(tutor, "game_results_updated");
  rejoined.socket.emit("submit_game_result", { sessionId, result: { ...firstResult, score: 1 } });
  expect((await duplicate).gameState.results["arcade-first"].score).toBe(10);
  const updates = [tutor, late.socket, rejoined.socket].map((socket) =>
    nextEvent<GameUpdate>(socket, "game_results_updated", ({ gameState }) => !!gameState.results["arcade-late"]));
  const lateResult = playPotion(started!, 7_000, 8);
  expect(lateResult.potionRush).toEqual({ served: 1, serviceMs: 7_000 });
  late.socket.emit("submit_game_result", { sessionId, result: lateResult });
  for (const update of await Promise.all(updates)) {
    expect(update.gameState.results).toMatchObject({
      "arcade-first": { score: 10, potionRushRank: 2 },
      "arcade-late": { score: 8, potionRushRank: 1 },
    });
  }
  expect(persistAnswer).toHaveBeenCalledTimes(2);
});

it.each(["dragon-flight", "wizard-vs-zombie"] as const)("keeps %s results after the tutor closes during feedback and persists each student once", async (gameId) => {
  const words = [
    { term: "forest", thaiTranslation: "ป่า" },
    { term: "mountain", thaiTranslation: "ภูเขา" },
    ...(gameId === "dragon-flight" ? [
      { term: "bird", thaiTranslation: "นก" },
      { term: "cloud", thaiTranslation: "เมฆ" },
      { term: "river", thaiTranslation: "แม่น้ำ" },
      { term: "shield", thaiTranslation: "โล่" },
    ] : []),
  ];
  const { tutor, sessionId, join } = await openArcadeRoom(VOCABULARY_GAME_PHASE, { words });
  const { socket: first } = await join("arcade-first");
  const { socket: second } = await join("arcade-second");

  const voting = nextState(first, "voting");
  tutor.emit("start_game_vote", { sessionId, phase: VOCABULARY_GAME_PHASE });
  await voting;
  if (gameId === "wizard-vs-zombie") {
    const voted = nextEvent<GameUpdate>(tutor, "game_votes_updated");
    first.emit("submit_game_vote", { sessionId, gameId });
    expect((await voted).gameState.votes).toEqual({ "arcade-first": gameId });
  }
  const ready = nextState(tutor, "ready");
  tutor.emit("lock_game_vote", { sessionId });
  expect((await ready).gameState.selectedGameId).toBe(gameId);
  const playing = Promise.all([first, second].map((socket) => nextState(socket, "playing")));
  tutor.emit("start_game_countdown", { sessionId, durationMs: 30 });
  const [{ gameState }] = await playing;

  const durationMs = getArcadeRoundDuration(gameId, words.length);
  const closedAt = gameId === "dragon-flight" ? 9_700 : 5_700;
  function playAnswer(correct: boolean) {
    const seed = gameState.playingStartedAt!;
    if (gameId === "dragon-flight") {
      const firstGate = createDragonFlight(words, seed, durationMs);
      const timedOut = stepDragonFlight(firstGate, { type: "tick" }, firstGate.transitionAtMs);
      const gate = stepDragonFlight(timedOut, { type: "tick" }, timedOut.transitionAtMs);
      const side = dragonChoices(gate)[0]?.correct === correct ? 0 : 1;
      const flight = stepDragonFlight(gate, { type: "gate", side, gateId: gate.cursor }, closedAt - 200);
      expect(flight).toMatchObject({ phase: "flight", outcome: correct ? "correct" : "incorrect" });
      return dragonResult(flight, closedAt);
    }

    const approach = createWizardRound(words, seed);
    const choice = stepWizard(approach, { type: "tick" }, 900);
    const side = choice.question!.choices[0].correct === correct ? 0 : 1;
    const feedback = stepWizard(choice, { type: "answer", encounterId: choice.encounterId, side }, closedAt - 200);
    expect(feedback).toMatchObject({ phase: "feedback", outcome: correct ? "correct" : "wrong" });
    const closed = stepWizard(feedback, { type: "close" }, closedAt);
    expect(closed.endReason).toBe("closed");
    return wizardResult(closed);
  }

  function playAllDragonGates() {
    let state = createDragonFlight(words, gameState.playingStartedAt!, durationMs);
    for (let index = 0; index < state.questions.length; index++) {
      if (index > 0) state = stepDragonFlight(state, { type: "tick" }, state.transitionAtMs);
      const side = dragonChoices(state)[0]?.correct ? 0 : 1;
      state = stepDragonFlight(state, { type: "gate", side, gateId: state.cursor }, 400 + index * 1_000);
      expect(state).toMatchObject({ phase: "flight", outcome: "correct" });
    }
    return dragonResult(state, closedAt);
  }

  function resultAfterClose(rawResult: ReturnType<typeof dragonResult>) {
    const result = toLessonGameResult(rawResult, closedAt, gameId);
    const { score, correct: count, total } = result;
    return { gameId, score, correct: count, total, durationMs: result.durationMs };
  }

  const firstResult = resultAfterClose(playAnswer(true));
  const secondResult = resultAfterClose(gameId === "dragon-flight" ? playAllDragonGates() : playAnswer(false));
  expect(firstResult).toEqual({
    gameId, score: 1, correct: 1, total: gameId === "dragon-flight" ? 10 : words.length, durationMs: closedAt,
  });
  expect(secondResult).toEqual({
    gameId, score: gameId === "dragon-flight" ? 10 : 0,
    correct: gameId === "dragon-flight" ? 10 : 0, total: gameId === "dragon-flight" ? 10 : words.length, durationMs: closedAt,
  });

  const ended = nextEvent<GameUpdate>(second, "game_results_updated");
  tutor.emit("end_game", { sessionId });
  expect((await ended).gameState).toMatchObject({ status: "results", results: {} });

  const accepted = nextEvent<GameUpdate>(tutor, "game_results_updated");
  first.emit("submit_game_result", { sessionId, result: firstResult });
  const scored = (await accepted).gameState.results["arcade-first"];
  expect(scored).toEqual({
    ...firstResult, studentId: "arcade-first", name: "arcade-first", submittedAt: expect.any(Number),
  });
  const duplicate = nextEvent<GameUpdate>(tutor, "game_results_updated");
  first.emit("submit_game_result", { sessionId, result: { ...firstResult, score: 9 } });
  expect((await duplicate).gameState.results["arcade-first"]).toEqual(scored);

  const both = Promise.all([tutor, first, second].map((socket) =>
    nextEvent<GameUpdate>(socket, "game_results_updated", ({ gameState }) => !!gameState.results["arcade-second"])));
  second.emit("submit_game_result", { sessionId, result: secondResult });
  for (const { gameState: results } of await both) {
    expect(results.status).toBe("results");
    expect(results.results).toEqual({
      "arcade-first": scored,
      "arcade-second": { ...secondResult, studentId: "arcade-second", name: "arcade-second", submittedAt: expect.any(Number) },
    });
  }
  expect(vi.mocked(persistAnswer).mock.calls.map(([entry]) => [entry.studentId, JSON.parse(entry.answerText)])).toEqual([
    ["arcade-first", firstResult],
    ["arcade-second", secondResult],
  ]);
});

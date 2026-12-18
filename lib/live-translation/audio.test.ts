import assert from "node:assert/strict";
import test from "node:test";
import { RollingPcm, cueDecision, hasSpeech, mediaTimeAt, resample, speechRatio } from "./audio.ts";
import { freeStationLine, nllbFromWhisper, sameTarget, stationSpeech } from "./languages.ts";
import { countryOf, isGenreName } from "../iptv.ts";
import { OrderedTranslations, normalizeSpeech, spokenCaption, subtitleLines } from "./text.ts";

test("resampling keeps the duration", () => {
  const input = new Float32Array(48_000);
  for (let index = 0; index < input.length; index += 1) input[index] = Math.sin(index / 20);
  const output = resample(input, 48_000, 16_000);
  assert.equal(output.length, 16_000);
});

test("silence is not speech and a tone is", () => {
  assert.equal(hasSpeech(new Float32Array(16_000)), false);
  const tone = new Float32Array(16_000);
  for (let index = 0; index < tone.length; index += 1) tone[index] = index % 100 < 50 ? 0.2 : -0.2;
  assert.ok(speechRatio(tone) > 0.5);
});

test("a caption follows the playback clock and stays up when recognition finishes late", () => {
  const marks = [{ index: 0, time: 10 }, { index: 16_000, time: 11 }, { index: 32_000, time: 12 }];
  assert.equal(mediaTimeAt(marks, 8_000, 0), 10.5);
  assert.equal(cueDecision(10.2, 10.5, 12), "wait");
  assert.equal(cueDecision(11, 10.5, 12), "show");
  assert.equal(cueDecision(14, 10.5, 12), "show");
  assert.equal(cueDecision(30, 10.5, 12), "drop");
  assert.equal(cueDecision(Number.NaN, 10.5, 12), "show");
});

test("the rolling buffer drops audio that is too old", () => {
  const buffer = new RollingPcm(4);
  buffer.push(new Float32Array([1, 2, 3]));
  buffer.push(new Float32Array([4, 5]));
  assert.deepEqual(Array.from(buffer.slice(buffer.origin, buffer.origin + buffer.length)), [4, 5]);
});

test("translations stay ordered and a segment is not repeated", () => {
  const queue = new OrderedTranslations();
  assert.equal(queue.remember("a"), true);
  assert.equal(queue.remember("a"), false);
  const order: number[] = [];
  const first = queue.enqueue(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
    order.push(1);
  });
  const second = queue.enqueue(async () => {
    order.push(2);
  });
  return Promise.all([first, second]).then(() => {
    assert.deepEqual(order, [1, 2]);
  });
});

test("a finished translation is reused", () => {
  const queue = new OrderedTranslations();
  queue.store("en|sw|hello", "habari");
  assert.equal(queue.cached("en|sw|hello"), "habari");
});

test("subtitles wrap and the same language is not translated again", () => {
  const lines = subtitleLines("one two three four five six seven eight nine ten", 12);
  assert.ok(lines.length > 2);
  assert.equal(lines.some((line) => line.includes("...")), false);
  const caption = spokenCaption("ONE TWO THREE FOUR FIVE SIX SEVEN EIGHT NINE TEN");
  assert.equal(caption.includes("..."), false);
  assert.equal(caption.includes("\n"), true);
  assert.equal(caption[0], "O");
  assert.equal(caption.slice(1), caption.slice(1).toLowerCase());
  assert.equal(spokenCaption("Hello there."), "Hello there.");
  assert.equal(sameTarget("swahili", "sw"), true);
  assert.equal(sameTarget("english", "sw"), false);
  assert.equal(freeStationLine("en", "french"), "english");
  assert.equal(freeStationLine("en", "english"), "keep");
  assert.equal(freeStationLine("orig", "french"), "keep");
  assert.equal(freeStationLine("fil", "english"), "translate");
  assert.equal(freeStationLine("fr", "french"), "keep");
  assert.equal(freeStationLine("ko", ""), "translate");
  assert.equal(nllbFromWhisper("japanese"), "jpn_Jpan");
  assert.equal(stationSpeech("Anime Animax"), "japanese");
  assert.equal(stationSpeech("K-drama"), "korean");
  assert.equal(stationSpeech("News"), "");
  assert.equal(isGenreName("Anime"), true);
  assert.equal(isGenreName("Japan"), false);
  assert.equal(countryOf({ group: "Anime", country: "Japan" }), "Japan");
  assert.equal(countryOf({ group: "K-drama", country: "K-drama" }), "");
  assert.equal(normalizeSpeech("Hello,  world!"), "hello world");
});

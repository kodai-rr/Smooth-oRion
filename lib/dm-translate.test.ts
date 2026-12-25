import assert from "node:assert/strict";
import test from "node:test";
import { detectSourceLang, guessSourceLang } from "./guess-lang.ts";

test("script detection picks the source language", () => {
  assert.equal(guessSourceLang("こんにちは", "en"), "ja");
  assert.equal(guessSourceLang("안녕하세요", "en"), "ko");
  assert.equal(guessSourceLang("你好", "en"), "zh");
  assert.equal(guessSourceLang("مرحبا", "en"), "ar");
  assert.equal(guessSourceLang("Привет", "en"), "ru");
  assert.equal(guessSourceLang("Привіт", "en"), "uk");
  assert.equal(detectSourceLang("Kumusta po kayo"), "fil");
  assert.equal(detectSourceLang("The stocks have had a rough week"), "en");
  assert.equal(detectSourceLang("Hola, gracias por el mensaje"), "es");
  assert.equal(detectSourceLang("Bonjour, merci pour le message"), "fr");
  assert.equal(detectSourceLang("Mambo vipi, hali gani leo?"), "sw");
  assert.equal(detectSourceLang("Habari, unaendeleaje?"), "sw");
  assert.equal(detectSourceLang("Markets closed today"), "en");
});

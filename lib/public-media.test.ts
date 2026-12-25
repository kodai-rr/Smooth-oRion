import assert from "node:assert/strict";
import test from "node:test";
import { isPublicMediaId, openMovieOk, publicLicenseOk } from "./public-media.ts";

test("public media keeps only licenses those sources allow to stream", () => {
  assert.equal(publicLicenseOk("Public domain"), true);
  assert.equal(publicLicenseOk("CC BY 3.0 https://creativecommons.org/licenses/by/3.0"), true);
  assert.equal(publicLicenseOk("http://creativecommons.org/licenses/publicdomain/"), true);
  assert.equal(publicLicenseOk("https://creativecommons.org/licenses/by-nc-sa/4.0/"), false);
  assert.equal(publicLicenseOk(""), false);
  assert.equal(publicLicenseOk("", true), true);
});

test("public media ids stay on archive and commons", () => {
  assert.equal(isPublicMediaId("archive:The_Cocaine_Fiends"), true);
  assert.equal(isPublicMediaId("commons:197148047"), true);
  assert.equal(isPublicMediaId("org:DWNews"), false);
  assert.equal(isPublicMediaId("archive:bad id"), false);
});

test("open movies keep freely licensed Blender films and drop false public-domain uploads", () => {
  assert.equal(openMovieOk("Big Buck Bunny 640x360", "Blender Institute"), true);
  assert.equal(openMovieOk("Sintel", "Blender Foundation"), true);
  assert.equal(openMovieOk("Charge", "Blender Foundation"), true);
  assert.equal(openMovieOk("Happiness Charge Precure! - Complete Series [BD 1080p]", "Toei Animation"), false);
  assert.equal(openMovieOk("Thomas and Friends - Duck Takes Charge", "Thomas echo track"), false);
  assert.equal(openMovieOk("Duel Masters Charge (2004)", "ShoPro"), false);
  assert.equal(openMovieOk("Transfer Charge From Phone To Phone", "www.techzaada.com"), false);
});

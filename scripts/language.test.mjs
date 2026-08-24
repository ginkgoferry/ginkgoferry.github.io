import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canonicalLanguageTag,
  giscusLanguage,
  openGraphLocale,
} from '../src/utils/language.mjs';

test('language helpers canonicalize tags for HTML and Open Graph', () => {
  assert.equal(canonicalLanguageTag(' EN-us '), 'en-US');
  assert.equal(canonicalLanguageTag('zh_hans'), null);
  assert.equal(openGraphLocale('zh-Hans'), 'zh_CN');
  assert.equal(openGraphLocale('pt-BR'), 'pt_BR');
});

test('giscus language mapping only emits supported upstream locale keys', () => {
  assert.equal(giscusLanguage('zh-Hant'), 'zh-Hant');
  assert.equal(giscusLanguage('zh-HK'), 'zh-HK');
  assert.equal(giscusLanguage('el-GR'), 'gr');
  assert.equal(giscusLanguage('sr-Latn'), 'hbs');
  assert.equal(giscusLanguage('fi-FI'), 'en');
  assert.equal(giscusLanguage('not_a_language'), 'en');
});

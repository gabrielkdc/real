import assert from 'node:assert/strict';
import test from 'node:test';
import { matchVoiceKeyword, normalizeTranscript } from './keywordMatcher.ts';

test('normalizeTranscript removes accents, punctuation, and extra spaces', () => {
  assert.equal(
    normalizeTranscript('  ¡Auxílio, por favor!  '),
    'auxilio por favor'
  );
});

test('matches default Spanish emergency keywords case- and accent-insensitively', () => {
  const keywords = ['Auxilio', 'Socorro', 'Ayuda'];
  assert.equal(matchVoiceKeyword('Por favor ¡AUXÍLIO! rápido', keywords), 'Auxilio');
  assert.equal(matchVoiceKeyword('necesito ayuda ahora', keywords), 'Ayuda');
  assert.equal(matchVoiceKeyword('socorro', keywords), 'Socorro');
});

test('matches custom neutral words without false substring matches', () => {
  const keywords = ['manzana', 'llave roja'];
  assert.equal(matchVoiceKeyword('trae la manzana verde', keywords), 'manzana');
  assert.equal(matchVoiceKeyword('busca la llave roja hoy', keywords), 'llave roja');
  assert.equal(matchVoiceKeyword('manzanilla caliente', keywords), null);
});

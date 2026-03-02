import { describe, it, expect } from 'vitest';
import { parseFrenchDate, normalizeText } from '../../utils/dateParsing.js';

describe('date parsing', () => {
  it('normalizes accents and apostrophes', () => {
    expect(normalizeText('Aujourd’hui')).toBe('aujourdhui');
  });

  it('parses today', () => {
    const now = new Date(2026, 2, 2, 10, 0, 0);
    const date = parseFrenchDate("Aujourd'hui", now);
    expect(date).toBeInstanceOf(Date);
    expect(date.getFullYear()).toBe(2026);
    expect(date.getMonth()).toBe(2);
    expect(date.getDate()).toBe(2);
  });

  it('parses tomorrow with time', () => {
    const now = new Date(2026, 2, 2, 10, 0, 0);
    const date = parseFrenchDate('Demain a 14h30', now);
    expect(date.getFullYear()).toBe(2026);
    expect(date.getMonth()).toBe(2);
    expect(date.getDate()).toBe(3);
    expect(date.getHours()).toBe(14);
    expect(date.getMinutes()).toBe(30);
  });

  it('extractTime still works with normalizeText when using HH:MM', () => {
    expect(normalizeText('14:30')).toBe('14:30');
    const now = new Date(2026, 2, 2, 10, 0, 0);
    const date = parseFrenchDate('Demain a 14:30', now);
    expect(date.getHours()).toBe(14);
    expect(date.getMinutes()).toBe(30);
  });

  it('parses after tomorrow', () => {
    const now = new Date(2026, 2, 2, 10, 0, 0);
    const date = parseFrenchDate('Apres demain', now);
    expect(date.getFullYear()).toBe(2026);
    expect(date.getMonth()).toBe(2);
    expect(date.getDate()).toBe(4);
  });

  it('parses weekday date', () => {
    const now = new Date(2026, 2, 2, 10, 0, 0);
    const date = parseFrenchDate('vendredi 5 juin', now);
    expect(date.getMonth()).toBe(5);
    expect(date.getDate()).toBe(5);
  });

  it('parses availability sentence', () => {
    const now = new Date(2026, 2, 2, 10, 0, 0);
    const date = parseFrenchDate('Prochaine disponibilite vendredi 5 juin', now);
    expect(date.getMonth()).toBe(5);
    expect(date.getDate()).toBe(5);
  });

  it('parses glued availability sentence', () => {
    const now = new Date(2026, 2, 2, 10, 0, 0);
    const date = parseFrenchDate('Prochaine disponibilitevendredi 12 juin', now);
    expect(date.getMonth()).toBe(5);
    expect(date.getDate()).toBe(12);
  });

  it('parses numeric date', () => {
    const now = new Date(2026, 2, 2, 10, 0, 0);
    const date = parseFrenchDate('05/06', now);
    expect(date.getMonth()).toBe(5);
    expect(date.getDate()).toBe(5);
  });

  it('parses date with year', () => {
    const now = new Date(2026, 2, 2, 10, 0, 0);
    const date = parseFrenchDate('12 fevrier 2027', now);
    expect(date.getFullYear()).toBe(2027);
    expect(date.getMonth()).toBe(1);
    expect(date.getDate()).toBe(12);
  });

  it('parses date without year and rolls to next year if past', () => {
    const now = new Date(2026, 11, 20, 10, 0, 0);
    const date = parseFrenchDate('12 fevrier', now);
    expect(date.getFullYear()).toBe(2027);
    expect(date.getMonth()).toBe(1);
    expect(date.getDate()).toBe(12);
  });

  it('returns null when no availability', () => {
    const now = new Date(2026, 2, 2, 10, 0, 0);
    const date = parseFrenchDate('Aucune disponibilite en ligne', now);
    expect(date).toBeNull();
  });
});

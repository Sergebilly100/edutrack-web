import { describe, it, expect } from 'vitest'
import { formatCompactFcfa, formatFcfa, formatFcfaBalance, formatMillionsFcfa, formatRate } from '../formatting'

// Intl.NumberFormat with the "fr" locale uses U+00A0 (NBSP) or U+202F
// (NARROW NO-BREAK SPACE) between thousands groups and before the currency
// symbol. Normalise both to a regular space so assertions stay readable
// regardless of the Node/ICU version.
const NBSP_PATTERN = new RegExp('[\\u00A0\\u202F]', 'g')
const stripNbsp = (value: string): string => value.replace(NBSP_PATTERN, ' ')

describe('formatFcfa', () => {
  it('should format zero correctly', () => {
    expect(stripNbsp(formatFcfa(0))).toBe('0 FCFA')
  })

  it('should format thousands with space separator', () => {
    expect(stripNbsp(formatFcfa(1000))).toBe('1 000 FCFA')
  })

  it('should format large numbers correctly', () => {
    expect(stripNbsp(formatFcfa(1000000))).toBe('1 000 000 FCFA')
    expect(stripNbsp(formatFcfa(235000))).toBe('235 000 FCFA')
  })

  it('should handle decimal numbers by rounding', () => {
    expect(stripNbsp(formatFcfa(1234.56))).toBe('1 235 FCFA')
  })
})

describe('formatFcfaBalance', () => {
  it('labels a negative balance as an advance', () => {
    expect(stripNbsp(formatFcfaBalance(-120000))).toBe('Trop-perçu de 120 000 FCFA')
  })

  it('formats non-negative balances as amounts due', () => {
    expect(stripNbsp(formatFcfaBalance(200000))).toBe('200 000 FCFA')
    expect(stripNbsp(formatFcfaBalance(0))).toBe('0 FCFA')
  })
})

describe('formatMillionsFcfa', () => {
  it('formats axis amounts in millions of FCFA', () => {
    expect(stripNbsp(formatMillionsFcfa(6_000_000))).toBe('6 M FCFA')
    expect(stripNbsp(formatMillionsFcfa(650_000))).toBe('0,7 M FCFA')
  })
})

describe('formatCompactFcfa', () => {
  it('keeps a small amount readable instead of rounding it to 0 M', () => {
    expect(stripNbsp(formatCompactFcfa(30_000))).toBe('30 k FCFA')
    expect(stripNbsp(formatCompactFcfa(7_500))).toBe('7,5 k FCFA')
    expect(stripNbsp(formatCompactFcfa(500))).toBe('500 FCFA')
    expect(stripNbsp(formatCompactFcfa(0))).toBe('0 FCFA')
  })

  it('switches to millions from 1 M FCFA', () => {
    expect(stripNbsp(formatCompactFcfa(6_000_000))).toBe('6 M FCFA')
    expect(stripNbsp(formatCompactFcfa(1_250_000))).toBe('1,3 M FCFA')
  })
})

describe('formatRate', () => {
  it('should format percentage and round to nearest integer', () => {
    expect(formatRate(87.3)).toBe('87%')
    expect(formatRate(87.8)).toBe('88%')
  })

  it('should handle zero', () => {
    expect(formatRate(0)).toBe('0%')
  })

  it('should handle 100', () => {
    expect(formatRate(100)).toBe('100%')
  })

  it('should round half values correctly', () => {
    expect(formatRate(87.5)).toBe('88%')
    expect(formatRate(86.5)).toBe('87%')
  })
})

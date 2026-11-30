import {
  addPaise,
  assertSafePaise,
  formatINR,
  MAX_SINGLE_AMOUNT_PAISE,
  paiseToInputString,
  subtractPaise,
  toPaise,
} from '@/lib/money';

describe('money utilities', () => {
  describe('toPaise', () => {
    it('parses whole rupees and decimal strings without floating-point error', () => {
      expect(toPaise('0')).toEqual({ ok: true, data: 0 });
      expect(toPaise('1')).toEqual({ ok: true, data: 100 });
      expect(toPaise('19.99')).toEqual({ ok: true, data: 1999 });
      expect(toPaise('1.05')).toEqual({ ok: true, data: 105 });
      expect(toPaise('1.5')).toEqual({ ok: true, data: 150 });
      expect(toPaise('.50')).toEqual({ ok: true, data: 50 });
      expect(toPaise('12,500.75')).toEqual({ ok: true, data: 1250075 });
      expect(toPaise('₹ 1,00,000')).toEqual({ ok: true, data: 10000000 });
      expect(toPaise('99999999.99')).toEqual({ ok: true, data: MAX_SINGLE_AMOUNT_PAISE });
    });

    it('rejects invalid, negative, or >2 decimal inputs', () => {
      expect(toPaise('').ok).toBe(false);
      expect(toPaise('   ').ok).toBe(false);
      expect(toPaise('-100').ok).toBe(false);
      expect(toPaise('10.123').ok).toBe(false);
      expect(toPaise('10.').ok).toBe(false);
      expect(toPaise('.').ok).toBe(false);
      expect(toPaise('1.2.3').ok).toBe(false);
      expect(toPaise('1e5').ok).toBe(false);
      expect(toPaise('100abc').ok).toBe(false);
      expect(toPaise(',100').ok).toBe(false);
      expect(toPaise('100,,00').ok).toBe(false);
      expect(toPaise('100000000.00').ok).toBe(false);
    });
  });

  describe('formatINR', () => {
    it('formats values using Indian number grouping', () => {
      expect(formatINR(0)).toBe('₹0');
      expect(formatINR(50000)).toBe('₹500');
      expect(formatINR(125000)).toBe('₹1,250');
      expect(formatINR(1250000)).toBe('₹12,500');
      expect(formatINR(10000000)).toBe('₹1,00,000');
      expect(formatINR(1234567890)).toBe('₹1,23,45,678.90');
      expect(formatINR(1000000000)).toBe('₹1,00,00,000');
    });

    it('formats decimals and negative values accurately', () => {
      expect(formatINR(1999)).toBe('₹19.99');
      expect(formatINR(105)).toBe('₹1.05');
      expect(formatINR(-25050)).toBe('-₹250.50');
      expect(formatINR(-10000000)).toBe('-₹1,00,000');
      expect(formatINR(10000, { showDecimals: 'always' })).toBe('₹100.00');
      expect(formatINR(1999, { showDecimals: 'never' })).toBe('₹19');
    });

    it('throws on non-integer or unsafe numbers', () => {
      expect(() => formatINR(12.5)).toThrow(RangeError);
      expect(() => formatINR(Number.NaN)).toThrow(RangeError);
    });
  });

  describe('paiseToInputString & safe integer arithmetic', () => {
    it('converts paise back to plain rupee input strings', () => {
      expect(paiseToInputString(0)).toBe('0');
      expect(paiseToInputString(125000)).toBe('1250');
      expect(paiseToInputString(125005)).toBe('1250.05');
      expect(paiseToInputString(1999)).toBe('19.99');
      expect(() => paiseToInputString(-1)).toThrow(RangeError);
    });

    it('adds and subtracts safe integers without float errors and rejects cumulative overflow', () => {
      expect(addPaise(1999, 1)).toBe(2000);
      expect(subtractPaise(2000, 1999)).toBe(1);
      expect(() => assertSafePaise(1.5)).toThrow(RangeError);
      expect(() => addPaise(Number.MAX_SAFE_INTEGER, 1)).toThrow(RangeError);
      expect(() => addPaise(Number.MAX_SAFE_INTEGER - 10, 11)).toThrow(RangeError);
      expect(() => subtractPaise(Number.MIN_SAFE_INTEGER, 1)).toThrow(RangeError);
    });
  });
});

import { parseCsv, toCsv } from './csv';

describe('parseCsv', () => {
  it('es el inverso de toCsv (comillas, comas, saltos de línea y prefijo de fórmulas)', () => {
    const rows = [['a,b', 'dice "hola"', 'l1\nl2', '=SUMA(A1)', ''], ['x', '', '', '', 'z']];
    expect(parseCsv('﻿' + toCsv(rows))).toEqual(rows);
  });

  it('acepta LF, ";" como separador y omite líneas vacías', () => {
    expect(parseCsv('a;b\n\n1;"2;3"\n')).toEqual([['a', 'b'], ['1', '2;3']]);
  });
});

describe('toCsv', () => {
  it('escapa comas, comillas y saltos de línea', () => {
    expect(toCsv([['a,b', 'dice "hola"', 'l1\nl2', 5, null]])).toBe('"a,b","dice ""hola""","l1\nl2",5,\r\n');
  });

  it('neutraliza textos que parecerían fórmulas pero no los números', () => {
    expect(toCsv([['=SUMA(A1)', '+1', '-x', '@a', -5]])).toBe("'=SUMA(A1),'+1,'-x,'@a,-5\r\n");
  });
});

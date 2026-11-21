import { toCsv } from './csv';

describe('toCsv', () => {
  it('escapa comas, comillas y saltos de línea', () => {
    expect(toCsv([['a,b', 'dice "hola"', 'l1\nl2', 5, null]])).toBe('"a,b","dice ""hola""","l1\nl2",5,\r\n');
  });

  it('neutraliza textos que parecerían fórmulas pero no los números', () => {
    expect(toCsv([['=SUMA(A1)', '+1', '-x', '@a', -5]])).toBe("'=SUMA(A1),'+1,'-x,'@a,-5\r\n");
  });
});

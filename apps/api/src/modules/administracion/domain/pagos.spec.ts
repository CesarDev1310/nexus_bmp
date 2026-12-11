import {
  DIAS_DE_GRACIA,
  finDeGracia,
  firmar,
  firmaValida,
  graciaTerminada,
  proximoReintento,
  TOLERANCIA_FIRMA_MS,
} from './pagos';
import { sumarMeses } from './suscripcion';

const DIA = 86_400_000;
const ahora = new Date('2026-12-03T15:00:00Z');
const cuerpo = Buffer.from('{"id":"evt_1"}');
const cabecera = (secreto: string, marca = ahora.getTime(), c: Buffer = cuerpo) =>
  `t=${marca},v1=${firmar(secreto, marca, c)}`;

describe('HU-071 CA3: gracia y reintentos', () => {
  const primer = new Date('2026-12-01T00:00:00Z');

  it('la gracia termina exactamente a los 15 días del primer fallo', () => {
    expect(DIAS_DE_GRACIA).toBe(15);
    expect(graciaTerminada(primer, new Date(primer.getTime() + 15 * DIA - 1))).toBe(false);
    expect(graciaTerminada(primer, new Date(primer.getTime() + 15 * DIA))).toBe(true);
    expect(finDeGracia(primer).getTime()).toBe(primer.getTime() + 15 * DIA);
  });

  it('reintenta a los días 3, 7 y 11 y luego deja de hacerlo', () => {
    expect(proximoReintento(primer, 1)?.getTime()).toBe(primer.getTime() + 3 * DIA);
    expect(proximoReintento(primer, 2)?.getTime()).toBe(primer.getTime() + 7 * DIA);
    expect(proximoReintento(primer, 3)?.getTime()).toBe(primer.getTime() + 11 * DIA);
    expect(proximoReintento(primer, 4)).toBeNull();
  });
});

describe('HU-071 CA2: firma del webhook', () => {
  const secreto = 'secreto-de-prueba';

  it('acepta una firma correcta y reciente', () => {
    expect(firmaValida(secreto, cabecera(secreto), cuerpo, ahora)).toBe(true);
  });

  it.each([
    ['sin cabecera', undefined],
    ['vacía', ''],
    ['sin firma', `t=${ahora.getTime()}`],
    ['sin marca', `v1=${firmar(secreto, ahora.getTime(), cuerpo)}`],
    ['con otro secreto', cabecera('otro')],
    ['con una firma que no es hexadecimal', `t=${ahora.getTime()},v1=zz`],
    ['con una firma de otra longitud', `t=${ahora.getTime()},v1=ab`],
  ])('rechaza una cabecera %s', (_, valor) => {
    expect(firmaValida(secreto, valor, cuerpo, ahora)).toBe(false);
  });

  it('rechaza un cuerpo alterado', () => {
    expect(firmaValida(secreto, cabecera(secreto), Buffer.from('{"id":"evt_2"}'), ahora)).toBe(
      false,
    );
  });

  it('rechaza firmas viejas o del futuro: no se aceptan repeticiones', () => {
    const vieja = ahora.getTime() - TOLERANCIA_FIRMA_MS - 1;
    const futura = ahora.getTime() + TOLERANCIA_FIRMA_MS + 1;
    expect(firmaValida(secreto, cabecera(secreto, vieja), cuerpo, ahora)).toBe(false);
    expect(firmaValida(secreto, cabecera(secreto, futura), cuerpo, ahora)).toBe(false);
    expect(
      firmaValida(secreto, cabecera(secreto, ahora.getTime() - TOLERANCIA_FIRMA_MS), cuerpo, ahora),
    ).toBe(true);
  });
});

describe('sumarMeses', () => {
  it.each([
    ['2026-01-15', 12, '2027-01-15'],
    ['2026-01-31', 1, '2026-02-28'],
    ['2028-01-31', 1, '2028-02-29'],
    ['2026-11-30', 3, '2027-02-28'],
    ['2026-12-31', 6, '2027-06-30'],
  ])('%s + %i meses = %s', (dia, meses, esperado) => {
    expect(sumarMeses(dia, meses)).toBe(esperado);
  });
});

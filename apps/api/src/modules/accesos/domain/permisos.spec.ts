import { amplia, combinar, ROLES_PREDEFINIDOS } from './permisos';

const rol = (clave: string) => {
  const encontrado = ROLES_PREDEFINIDOS.find((r) => r.clave === clave);
  if (!encontrado) throw new Error(clave);
  return encontrado;
};

describe('Permisos efectivos (HU-009, D-12)', () => {
  it('une los roles y prevalece el alcance más amplio', () => {
    const efectivos = combinar([rol('colaborador'), rol('jefe_area')]);

    expect(efectivos.permisos.get('solicitudes.consultar')).toBe('area');
    expect(efectivos.permisos.get('documentos.eliminar')).toBe('propios');
    expect(efectivos.permisos.get('solicitudes.aprobar')).toBe('area');
    expect(efectivos.permisos.has('configuracion.consultar')).toBe(false);
  });

  it('exportar acompaña a la consulta salvo para el Colaborador', () => {
    expect(combinar([rol('colaborador')]).permisos.has('solicitudes.exportar')).toBe(false);
    expect(combinar([rol('analista')]).permisos.get('solicitudes.exportar')).toBe('empresa');
  });

  it('solo es auditor puro quien tiene únicamente el rol Auditor', () => {
    expect(combinar([rol('auditor')]).auditorPuro).toBe(true);
    expect(combinar([rol('auditor'), rol('colaborador')]).auditorPuro).toBe(false);
    expect(combinar([]).auditorPuro).toBe(false);
  });

  it('el Auditor no tiene ninguna operación de escritura', () => {
    const escrituras = rol('auditor').permisos.filter(
      (p) => p.operacion !== 'consultar' && p.operacion !== 'exportar',
    );
    expect(escrituras).toEqual([]);
  });

  it('detecta que un cambio otorgaría al actor algo que no tiene', () => {
    const actor = combinar([rol('administrador')]);
    const antes = rol('colaborador');
    const conAprobar = {
      permisos: [
        ...antes.permisos,
        { modulo: 'solicitudes', operacion: 'aprobar', alcance: 'empresa' } as const,
      ],
      especiales: [],
    };

    expect(amplia(actor, antes, conAprobar)).toBe(true);
    expect(amplia(actor, antes, { permisos: [], especiales: [] })).toBe(false);
    expect(amplia(actor, antes, { permisos: [], especiales: ['gastos.anular'] })).toBe(true);
  });
});

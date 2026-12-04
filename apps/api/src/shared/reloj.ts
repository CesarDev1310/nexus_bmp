/** Fuente de la hora actual. Inyectable para probar plazos sin esperar (S-05). */
export abstract class Reloj {
  abstract ahora(): Date;
}

export class RelojSistema extends Reloj {
  ahora(): Date {
    return new Date();
  }
}

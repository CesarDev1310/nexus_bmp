/** HU-018 CA7: cada 60 s mientras haya cambios. */
export const AUTOGUARDADO_MS = 60_000;

/**
 * Guarda solo lo que cambió, nunca dos veces a la vez, y no pierde lo escrito durante un
 * guardado en curso.
 */
export class Autoguardado {
  private cambios = 0;
  private guardados = 0;
  private enCurso: Promise<void> | null = null;
  private intervalo?: ReturnType<typeof setInterval>;

  constructor(private readonly guardar: () => Promise<void>) {}

  marcar(): void {
    this.cambios += 1;
  }

  pendiente(): boolean {
    return this.cambios > this.guardados;
  }

  iniciar(alFallar: (error: unknown) => void): void {
    this.detener();
    this.intervalo = setInterval(() => void this.ahora().catch(alFallar), AUTOGUARDADO_MS);
  }

  detener(): void {
    clearInterval(this.intervalo);
  }

  /** Deja guardado todo lo escrito hasta este momento. */
  async ahora(): Promise<void> {
    while (this.enCurso) await this.enCurso.catch(() => undefined);
    if (!this.pendiente()) return;
    const marca = this.cambios;
    this.enCurso = this.guardar().then(() => {
      this.guardados = marca;
    });
    try {
      await this.enCurso;
    } finally {
      this.enCurso = null;
    }
  }

  reiniciar(): void {
    this.cambios = 0;
    this.guardados = 0;
  }
}

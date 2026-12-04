import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import * as argon2 from 'argon2';
import { Contrasenas } from '../application/puertos';

/** Argon2id (D-14, RNF-002). */
@Injectable()
export class ContrasenasArgon2 extends Contrasenas {
  /** Iguala el tiempo de respuesta cuando el correo no existe (HU-001 CA2). */
  private readonly hashFicticio = this.hashear(randomBytes(32).toString('hex'));

  hashear(password: string): Promise<string> {
    return argon2.hash(password, { type: argon2.argon2id });
  }

  async verificar(hash: string | null, password: string): Promise<boolean> {
    const coincide = await argon2.verify(hash ?? (await this.hashFicticio), password);
    return hash !== null && coincide;
  }
}

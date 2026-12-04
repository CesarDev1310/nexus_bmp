import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { cifrar, descifrar } from './cifrado.mjs';
import { fechaDe, marca, vencidos } from './retencion.mjs';

async function leer(flujo) {
  const trozos = [];
  for await (const trozo of flujo) trozos.push(trozo);
  return Buffer.concat(trozos);
}

test('TC-032 conserva 30 días: 29 y 30 se quedan, 31 se borra', () => {
  const ahora = new Date('2026-12-03T00:00:00Z');
  const hace = (dias) => `${marca(new Date(ahora - dias * 86400000))}.tar.enc`;
  assert.deepEqual(vencidos([hace(29), hace(30), hace(31)], ahora), [hace(31)]);
  assert.equal(fechaDe(hace(31)).toISOString(), '2026-11-02T00:00:00.000Z');
});

test('nunca borra la única copia base, aunque sea vieja', () => {
  const vieja = '20200101T000000Z.tar.enc';
  assert.deepEqual(vencidos([vieja], new Date(), { conservarUltimo: true }), []);
});

test('TC-032 cifra los respaldos y detecta alteraciones y claves erróneas', async () => {
  const carpeta = await mkdtemp(join(tmpdir(), 'nexus-'));
  try {
    const archivo = join(carpeta, 'copia.enc');
    const clave = randomBytes(32);
    const claro = Buffer.from('dato confidencial '.repeat(1000));
    await cifrar(Readable.from([claro]), archivo, clave);

    const guardado = await readFile(archivo);
    assert.equal(guardado.includes(Buffer.from('confidencial')), false);
    assert.deepEqual(await leer(await descifrar(archivo, clave)), claro);
    await assert.rejects(async () => leer(await descifrar(archivo, randomBytes(32))));

    guardado[guardado.length - 20] ^= 1;
    await writeFile(archivo, guardado);
    await assert.rejects(async () => leer(await descifrar(archivo, clave)));
  } finally {
    await rm(carpeta, { recursive: true, force: true });
  }
});

// Instalación y recuperación de Superadministradores (HU-086). Se ejecuta en el servidor.
//
//   npm run superadmin -- --correo super1@nexus.test --nombres Ana --apellidos Ruiz
//   npm run superadmin -- --verificar
//   npm run superadmin -- --recuperar --correo super1@nexus.test \
//       --operaciones "Nombre" --seguridad "Nombre" --motivo "..."
//
// `--mostrar-enlace` imprime el enlace además de enviarlo por correo.
import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { CorreoService } from '../modules/correo';
import { SuperadminService } from '../modules/identidad';
import { cargarArchivoEnv } from '../shared/entorno';

const opcion = (nombre: string): string => {
  const indice = process.argv.indexOf(`--${nombre}`);
  return indice === -1 ? '' : (process.argv[indice + 1] ?? '').trim();
};
const marcada = (nombre: string) => process.argv.includes(`--${nombre}`);

async function ejecutar(): Promise<number> {
  cargarArchivoEnv();
  process.env.TAREAS_ACTIVAS = '0';
  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
  const superadmin = app.get(SuperadminService);
  const origen = { correlacionId: randomUUID(), ip: null };
  const correo = opcion('correo');
  try {
    if (marcada('verificar')) {
      const activos = await superadmin.activos();
      console.log(`Superadministradores activos: ${activos} (producción exige 2).`);
      return activos >= 2 ? 0 : 1;
    }

    let enlace: string;
    if (marcada('recuperar')) {
      enlace = await superadmin.recuperar(
        {
          correo,
          operaciones: opcion('operaciones'),
          seguridad: opcion('seguridad'),
          motivo: opcion('motivo'),
        },
        origen,
      );
      console.log('Cuenta recuperada. Se envió un enlace al titular.');
    } else {
      const datos = { correo, nombres: opcion('nombres'), apellidos: opcion('apellidos') };
      if (!/^\S+@\S+\.\S+$/.test(correo) || !datos.nombres || !datos.apellidos) {
        console.error('Indique --correo, --nombres y --apellidos.');
        return 1;
      }
      const resultado = await superadmin.instalar(datos, origen);
      if (!('enlace' in resultado)) {
        const motivos = {
          existente: 'Ya existe un Superadministrador; no se hizo nada.',
          en_curso: 'Hay otra instalación en curso.',
          otro_correo: 'Hay una cuenta pendiente de activar con otro correo.',
        };
        console.error(motivos[resultado.resultado]);
        return 1;
      }
      enlace = resultado.enlace;
      console.log(
        resultado.resultado === 'creada'
          ? 'Cuenta creada. Se envió el enlace de activación.'
          : 'Se reemitió el enlace de activación; el anterior ya no sirve.',
      );
    }
    if (marcada('mostrar-enlace')) console.log(enlace);
    await app.get(CorreoService).procesarPendientes();
    return 0;
  } finally {
    await app.close();
  }
}

ejecutar().then(
  (codigo) => process.exit(codigo),
  (error: Error) => {
    console.error(error.message);
    process.exit(1);
  },
);

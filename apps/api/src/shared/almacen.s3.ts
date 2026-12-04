import type { Readable } from 'node:stream';
import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutBucketVersioningCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { Almacen } from './almacen';
import { CONFIGURACION, type Configuracion } from './configuracion';

const ESPERA_MS = 3000;

@Injectable()
export class AlmacenS3 extends Almacen implements OnModuleInit {
  private readonly cliente: S3Client;
  private readonly bucket: string;

  constructor(@Inject(CONFIGURACION) private readonly configuracion: Configuracion) {
    super();
    const { endpoint, region, accessKey, secretKey, bucket } = configuracion.almacen;
    this.bucket = bucket;
    this.cliente = new S3Client({
      endpoint,
      region,
      forcePathStyle: true,
      credentials: { accessKeyId: accessKey, secretAccessKey: secretKey },
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    });
  }

  /** En desarrollo y pruebas crea el contenedor; en producción lo provee la infraestructura. */
  async onModuleInit(): Promise<void> {
    if (this.configuracion.entorno === 'production' && process.env.SERVICIOS_LOCALES !== '1') {
      return;
    }
    try {
      await this.comprobar();
    } catch {
      try {
        await this.cliente.send(new CreateBucketCommand({ Bucket: this.bucket }), this.opciones());
        await this.cliente.send(
          new PutBucketVersioningCommand({
            Bucket: this.bucket,
            VersioningConfiguration: { Status: 'Enabled' },
          }),
          this.opciones(),
        );
      } catch {
        // Si no hay almacenamiento, el endpoint de salud lo informa; no impide arrancar.
      }
    }
  }

  async guardar(clave: string, contenido: Buffer, tipo: string): Promise<void> {
    await this.cliente.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: clave,
        Body: contenido,
        ContentType: tipo,
      }),
    );
  }

  async leer(clave: string): Promise<Readable> {
    const respuesta = await this.cliente.send(
      new GetObjectCommand({ Bucket: this.bucket, Key: clave }),
    );
    return respuesta.Body as Readable;
  }

  async eliminar(clave: string): Promise<void> {
    await this.cliente.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: clave }));
  }

  async comprobar(): Promise<void> {
    await this.cliente.send(new HeadBucketCommand({ Bucket: this.bucket }), this.opciones());
  }

  private opciones() {
    return { abortSignal: AbortSignal.timeout(ESPERA_MS) };
  }
}

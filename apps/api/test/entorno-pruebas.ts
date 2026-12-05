// Las pruebas usan siempre la base `nexus_test`.
import { cargarArchivoEnv } from '../src/shared/entorno';

cargarArchivoEnv();
process.env.NODE_ENV = 'test';
process.env.DB_NAME = 'nexus_test';
process.env.TRUST_PROXY = '1';
process.env.ALLOWED_ORIGINS = 'http://localhost:4200';
process.env.S3_BUCKET = 'nexus-test';
process.env.ANTIVIRUS_MODO = 'simulado';

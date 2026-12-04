import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { SesionService } from '../sesion/sesion.service';

@Component({
  selector: 'app-inicio-sesion',
  imports: [ReactiveFormsModule],
  template: `
    <main class="mx-auto flex min-h-screen w-full max-w-sm flex-col justify-center p-4">
      <h1 class="text-2xl font-semibold">Ingresar a NEXUS</h1>

      @if (sesion.aviso(); as aviso) {
        <p role="status" class="mt-4 rounded-md border border-amber-600 bg-amber-50 p-3">
          {{ aviso }}
        </p>
      }
      @if (error(); as mensaje) {
        <p role="alert" class="mt-4 rounded-md border border-red-700 bg-red-50 p-3 text-red-800">
          {{ mensaje }}
        </p>
      }

      <form class="mt-6 space-y-4" [formGroup]="formulario" (ngSubmit)="enviar()" novalidate>
        <div>
          <label for="correo" class="mb-1 block font-medium">
            Correo <span aria-hidden="true">*</span>
          </label>
          <input
            id="correo"
            type="email"
            class="campo"
            formControlName="correo"
            autocomplete="username"
            required
            maxlength="254"
            [attr.aria-invalid]="falta('correo')"
            [attr.aria-describedby]="falta('correo') ? 'correo-error' : null"
          />
          @if (falta('correo')) {
            <p id="correo-error" class="mt-1 text-sm text-red-700">Ingrese su correo.</p>
          }
        </div>

        <div>
          <label for="password" class="mb-1 block font-medium">
            Contraseña <span aria-hidden="true">*</span>
          </label>
          <input
            id="password"
            type="password"
            class="campo"
            formControlName="password"
            autocomplete="current-password"
            required
            maxlength="128"
            [attr.aria-invalid]="falta('password')"
            [attr.aria-describedby]="falta('password') ? 'password-error' : null"
          />
          @if (falta('password')) {
            <p id="password-error" class="mt-1 text-sm text-red-700">Ingrese su contraseña.</p>
          }
        </div>

        <button type="submit" class="boton-primario w-full" [disabled]="enviando()">
          {{ enviando() ? 'Ingresando…' : 'Ingresar' }}
        </button>
        <p class="text-sm text-slate-600">Los campos con * son obligatorios.</p>
      </form>
    </main>
  `,
})
export class InicioSesion {
  protected readonly sesion = inject(SesionService);
  protected readonly formulario = inject(NonNullableFormBuilder).group({
    correo: ['', Validators.required],
    password: ['', Validators.required],
  });
  protected readonly enviando = signal(false);
  protected readonly error = signal<string | null>(null);
  private readonly intentado = signal(false);

  protected falta(campo: 'correo' | 'password'): boolean {
    return this.intentado() && !this.formulario.controls[campo].value.trim();
  }

  protected async enviar(): Promise<void> {
    this.intentado.set(true);
    this.error.set(null);
    if (this.falta('correo') || this.falta('password') || this.enviando()) return;

    this.enviando.set(true);
    const { correo, password } = this.formulario.getRawValue();
    try {
      await this.sesion.iniciar(correo.trim(), password);
    } catch (error) {
      this.error.set(
        error instanceof HttpErrorResponse && [401, 422, 429].includes(error.status)
          ? (error.error as { mensaje: string }).mensaje
          : 'No se pudo conectar. Intente nuevamente.',
      );
    } finally {
      this.enviando.set(false);
    }
  }
}

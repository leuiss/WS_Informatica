import { Component, computed, inject, input, output, signal } from '@angular/core';
import { Autenticacion } from '../../core/servicios/autenticacion';
import {
  MAXIMO_ENTRADA_FECHA_HORA, aEntradaFechaHora, deEntradaFechaHora, esEntradaFechaHoraValida,
} from '../../core/utilidades/fechas';
import { FechaEventoPipe } from '../fecha-evento.pipe';

/**
 * Texto que se convierte en campo de entrada cuando el modo edición
 * está activo. Fuera de edición no añade ningún marcado extra, para
 * que la página pública se vea exactamente igual que antes.
 */
@Component({
  selector: 'app-campo-editable',
  imports: [FechaEventoPipe],
  templateUrl: './campo-editable.html',
  styleUrl: './campo-editable.scss',
})
export class CampoEditable {
  readonly valor = input.required<string | null>();
  readonly marcador = input('');
  /** Área de texto: sus líneas las pone la página, con `--campo-lineas` en su hoja. */
  readonly multilinea = input(false);
  /** Clase del texto en modo lectura, para heredar el estilo del contenedor. */
  readonly editable = input(true);
  /**
   * `fecha-hora` recibe y emite ISO 8601, y emite cadena vacía si se borra:
   * quien lo usa decide si eso es «Por definir» o un cambio que no procede.
   */
  readonly tipo = input<'texto' | 'fecha-hora'>('texto');
  /**
   * Caracteres que exige el campo, sin contar los espacios de los extremos:
   * el mínimo de `@Length` en la API. Con 0 es opcional. Por debajo se
   * resalta, y el modo edición no deja guardar mientras quede alguno así.
   */
  readonly minimo = input(0);
  /**
   * Caracteres que admite como mucho: el máximo de `@Length` en la API. No se
   * resalta nada, porque el campo no deja escribir más. Con 0, sin límite.
   */
  readonly maximo = input(0);
  /**
   * Por qué el valor escrito no sirve —un enlace que no es de YouTube, por
   * ejemplo—, o `null` si sirve. Se resalta igual que un obligatorio sin
   * completar; que no deje guardar lo decide el servicio que lo cuenta.
   */
  readonly error = input<string | null>(null);

  readonly valorChange = output<string>();

  private readonly auth = inject(Autenticacion);
  protected readonly enEdicion = computed(() => this.auth.editando() && this.editable());
  protected readonly entradaFecha = computed(() => aEntradaFechaHora(this.valor()));
  protected readonly maximoFecha = MAXIMO_ENTRADA_FECHA_HORA;

  /**
   * La fecha tecleada aún no vale —un año a medio escribir—: se resalta y no
   * se emite, y al salir del campo vuelve la última fecha válida.
   */
  protected readonly fechaIncompleta = signal(false);

  private readonly faltaMinimo = computed(
    () => this.minimo() > 0 && (this.valor() ?? '').trim().length < this.minimo(),
  );

  protected readonly incompleto = computed(() => this.faltaMinimo() || this.error() !== null);

  /** Por qué se resalta, al pasar el puntero; el marcador ya dice qué va ahí. */
  protected readonly motivo = computed(() => {
    const error = this.error();
    if (error) return error;
    if (!this.faltaMinimo()) return null;
    return this.minimo() > 1 ? `Obligatorio: mínimo ${this.minimo()} caracteres` : 'Obligatorio';
  });

  protected emitir(evento: Event): void {
    const bruto = (evento.target as HTMLInputElement | HTMLTextAreaElement).value;
    if (this.tipo() !== 'fecha-hora') {
      this.valorChange.emit(bruto);
      return;
    }
    // Chrome da un valor completo con cada cifra del año: al teclear «2026»
    // pasa por los años 2, 20 y 202, que no deben llegar a guardarse.
    const valida = !bruto || esEntradaFechaHoraValida(bruto);
    this.fechaIncompleta.set(!valida);
    if (valida) this.valorChange.emit(deEntradaFechaHora(bruto));
  }

  /** Al salir con un año a medio escribir, el campo vuelve a la última fecha válida. */
  protected alSalirDeFecha(evento: Event): void {
    if (!this.fechaIncompleta()) return;
    (evento.target as HTMLInputElement).value = this.entradaFecha();
    this.fechaIncompleta.set(false);
  }
}

import { Directive, computed, effect, inject, input, signal } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ArchivoDescargable, ArchivosProtegidos } from '../../core/servicios/archivos-protegidos';
import { urlDescarga } from '../../core/servicios/repositorio';
import { urlFoto } from '../../core/servicios/galeria';

@Directive({
  selector: 'img[appFotoArchivo]',
  host: { '[attr.src]': 'src()' },
})
export class FotoArchivo {
  readonly archivoId = input.required<number>({ alias: 'appFotoArchivo' });
  readonly protegida = input(false);

  private readonly archivos = inject(ArchivosProtegidos);
  protected readonly src = signal<string | null>(null);

  constructor() {
    effect((alLimpiar) => {
      const url = urlFoto(this.archivoId());
      if (!this.protegida()) {
        this.src.set(url);
        return;
      }

      this.src.set(null);
      let vigente = true;
      let local: string | null = null;
      this.archivos.urlLocal(url).then(
        (obtenida) => {
          if (!vigente) {
            URL.revokeObjectURL(obtenida);
            return;
          }
          local = obtenida;
          this.src.set(obtenida);
        },
        () => undefined,
      );
      alLimpiar(() => {
        vigente = false;
        if (local) URL.revokeObjectURL(local);
      });
    });
  }
}

@Directive({
  selector: 'a[appDescargaArchivo]',
  host: {
    '[attr.href]': 'href()',
    '(click)': 'alHacerClic($event)',
  },
})
export class DescargaArchivo {
  readonly archivo = input.required<ArchivoDescargable>({ alias: 'appDescargaArchivo' });
  readonly protegida = input(false);

  private readonly archivos = inject(ArchivosProtegidos);
  private readonly aviso = inject(MatSnackBar);
  protected readonly href = computed(() => urlDescarga(this.archivo().id));

  protected alHacerClic(evento: MouseEvent): void {
    if (!this.protegida()) return;
    evento.preventDefault();
    const archivo = this.archivo();
    this.archivos.descargar(archivo).catch(() =>
      this.aviso.open(`No se pudo descargar «${archivo.nombre}.${archivo.extension}»`, 'Cerrar', {
        duration: 5000,
      }),
    );
  }
}

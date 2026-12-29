import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { Archivo } from '../modelos';
import { Workshops } from './workshops';
import { urlDescarga } from './repositorio';

export type ArchivoDescargable = Pick<Archivo, 'id' | 'nombre' | 'extension'>;

const PAUSA_ENTRE_DESCARGAS = 400;
const VIDA_URL_LOCAL = 60_000;

@Injectable({ providedIn: 'root' })
export class ArchivosProtegidos {
  private readonly http = inject(HttpClient);
  private readonly workshops = inject(Workshops);

  esPublico(workshopId: number | null | undefined): boolean {
    return workshopId != null && this.workshops.esPublicaGuardada(workshopId);
  }

  async urlLocal(url: string): Promise<string> {
    return URL.createObjectURL(await firstValueFrom(this.http.get(url, { responseType: 'blob' })));
  }

  async descargar(archivo: ArchivoDescargable): Promise<void> {
    await this.descargarDe(urlDescarga(archivo.id), `${archivo.nombre}.${archivo.extension}`);
  }

  /**
   * Descarga con la sesión cualquier dirección protegida de la API, con ese
   * nombre: un enlace normal no lleva el token. La usan también los archivos de
   * los equipos de la organización previa.
   */
  async descargarDe(url: string, nombre: string): Promise<void> {
    const local = await this.urlLocal(url);
    pulsarEnlace(local, nombre);
    setTimeout(() => URL.revokeObjectURL(local), VIDA_URL_LOCAL);
  }

  /**
   * Descarga varios archivos uno tras otro con enlaces temporales: la API no
   * empaqueta varios en uno, y abrirlos todos a la vez lo bloquean los
   * navegadores. Cada enlace lleva `download` y entra un instante en la página
   * para que el bloqueo del modo edición lo reconozca como descarga y no
   * pregunte si se quiere salir (`BloqueoEdicion`).
   */
  async descargarVarios(archivos: ArchivoDescargable[], protegidos: boolean): Promise<void> {
    for (const archivo of archivos) {
      if (protegidos) await this.descargar(archivo);
      else pulsarEnlace(urlDescarga(archivo.id), '');
      await new Promise((resolver) => setTimeout(resolver, PAUSA_ENTRE_DESCARGAS));
    }
  }
}

function pulsarEnlace(href: string, nombre: string): void {
  const enlace = document.createElement('a');
  enlace.href = href;
  enlace.download = nombre;
  document.body.append(enlace);
  enlace.click();
  enlace.remove();
}

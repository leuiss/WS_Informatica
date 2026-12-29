import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { API, Sobre, pedir } from './api';
import { Workshops } from './workshops';
import { EstadoPregunta, PreguntaVivo, RecuentoEstrellas, SalaVivo } from '../modelos';
import { CABECERA_CAPTCHA } from '../utilidades/captcha';
import { CABECERA_DISPOSITIVO, identificadorDelNavegador } from '../utilidades/dispositivo';

/**
 * La sala en vivo de las exposiciones, contra la API.
 *
 * A diferencia del resto de lo que se edita, nada de esto espera a «Guardar
 * cambios»: preguntar, dar la estrella, abrir o cerrar la sala y moderar van a
 * la API en el momento, porque pasan mientras la exposición ocurre. El estado
 * lo guarda el panel que lo enseña (`paginas/workshop-exposicion/sala-vivo`).
 */
@Injectable({ providedIn: 'root' })
export class Vivo {
  private readonly http = inject(HttpClient);
  private readonly workshops = inject(Workshops);

  async ver(exposicionId: number): Promise<SalaVivo> {
    const sala = await pedir(this.http.get<Sobre<SalaVivo>>(this.ruta(exposicionId), { headers: this.cabeceras() }));
    // El distintivo «En vivo» de la tarjeta, en la página de la edición.
    this.workshops.reflejarSala(exposicionId, sala.salaAbierta);
    return sala;
  }

  preguntar(exposicionId: number, datos: { texto: string; nombre: string | null }, captcha: string): Promise<PreguntaVivo> {
    return pedir(this.http.post<Sobre<PreguntaVivo>>(`${this.ruta(exposicionId)}/preguntas`, datos, {
      headers: this.cabeceras(captcha),
    }));
  }

  darEstrella(exposicionId: number, captcha: string): Promise<RecuentoEstrellas> {
    return pedir(this.http.put<Sobre<RecuentoEstrellas>>(`${this.ruta(exposicionId)}/estrella`, null, {
      headers: this.cabeceras(captcha),
    }));
  }

  quitarEstrella(exposicionId: number): Promise<RecuentoEstrellas> {
    return pedir(this.http.delete<Sobre<RecuentoEstrellas>>(`${this.ruta(exposicionId)}/estrella`, {
      headers: this.cabeceras(),
    }));
  }

  async fijarSala(exposicionId: number, abierta: boolean): Promise<boolean> {
    const { salaAbierta } = await pedir(this.http.patch<Sobre<{ salaAbierta: boolean }>>(
      `${this.ruta(exposicionId)}/sala`, { abierta },
    ));
    this.workshops.reflejarSala(exposicionId, salaAbierta);
    return salaAbierta;
  }

  moderar(preguntaId: number, estado: EstadoPregunta): Promise<PreguntaVivo> {
    return pedir(this.http.patch<Sobre<PreguntaVivo>>(`${API}/vivo/preguntas/${preguntaId}`, { estado }));
  }

  private ruta(exposicionId: number): string {
    return `${API}/vivo/exposiciones/${exposicionId}`;
  }

  private cabeceras(captcha?: string): HttpHeaders {
    let cabeceras = new HttpHeaders({ [CABECERA_DISPOSITIVO]: identificadorDelNavegador() });
    if (captcha) cabeceras = cabeceras.set(CABECERA_CAPTCHA, captcha);
    return cabeceras;
  }
}

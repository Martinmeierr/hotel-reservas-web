import { hayServidor } from '../api/cliente.ts'

/** Falló la descarga de una parte del programa, no lo que esa parte hace. */
export class ErrorCarga extends Error {}

/**
 * Para todo `import()`. Al publicar una versión nueva, los archivos de la anterior desaparecen:
 * una pestaña que quedó abierta no los encuentra y el navegador lo cuenta en inglés.
 */
export async function cargar<T>(traer: () => Promise<T>): Promise<T> {
  try {
    return await traer()
  } catch (e) {
    throw new ErrorCarga(
      (await hayServidor())
        ? 'Hay una versión nueva del sistema. Recargá la página y probá de nuevo.'
        : 'No hay conexión. Revisá internet y probá de nuevo; si sigue igual, recargá la página.',
      { cause: e },
    )
  }
}

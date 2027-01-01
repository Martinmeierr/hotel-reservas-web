# Selectores

Todos los desplegables del sistema son `src/componentes/Selector.tsx` (Headless UI Listbox). Un `<select>` o `<datalist>` suelto en `src` hace fallar `pruebas/selector.test.tsx`.

## Auditoría (31/12/2026)

Había 15 `<select>` en el código. No había `<datalist>` ni listas desplegables armadas a mano. Los campos de fecha y hora usan el calendario del navegador: no son selectores, pero llevan el mismo borde. «Datos para el comprobante» es un `<details>` que muestra campos, no una lista de opciones.

| Pantalla | Campo | Opciones | Deshabilitadas | Claro | Oscuro |
| --- | --- | --- | --- | --- | --- |
| Reservas | Filtrar por estado (sin etiqueta visible) | 7 | No | Revisado | Revisado |
| Reservas | Por dónde llegó | 7 | No | Revisado | Revisado |
| Alta y edición de reserva | Habitación | 45 | Sí: ocupada, bloqueada, fuera de servicio o ya elegida | Revisado | Revisado |
| Alta de reserva | Habitación 2 a 10 | 45 | Sí, igual que la anterior | Revisado | Revisado |
| Alta y edición de reserva | Designar como (uno por habitación) | 1 + los tipos cargados | No | Revisado | Revisado |
| Alta de reserva | Medio de la seña | 5 | No (el campo, sin seña) | Revisado | Revisado |
| Alta y edición de reserva | Desayuno | 2 o 3 | No | Revisado | Revisado |
| Alta y edición de reserva | Estacionamiento | 5 o 6 | No | Revisado | Revisado |
| Alta y edición de reserva | Por dónde llegó | 5 o 6 | No | Revisado | Revisado |
| Detalle de reserva, registrar pago | Medio | 5 | No | Revisado | Revisado |
| Detalle de reserva, cambiar de habitación | Pasa a la habitación | 44 | Sí: ocupada, bloqueada o fuera de servicio | Revisado | Revisado |
| Habitaciones, bloquear por fechas | Habitación | 45 | Sí: ocupada, bloqueada o fuera de servicio | Revisado | Revisado |
| Habitaciones, editar habitación | Tipo | Los tipos cargados | No | Revisado | Revisado |
| Importar Excel | Hoja (si el archivo tiene más de una) | Las del archivo | No | Revisado | Revisado |
| Importar Excel | Columna de cada dato (13 campos) | 1 + las columnas del archivo | No | Revisado | Revisado |
| Comprobante | Papel | 2 | No | Revisado | Revisado |

«Revisado» quiere decir reemplazado por `Selector`, que toma los colores del tema de las variables. Las medidas, los estados y la accesibilidad con la lista abierta se comprueban en los dos temas en `e2e/selectores.spec.ts`.

## Decisiones

- **Biblioteca: Headless UI 2.2.10.** React Aria agrega etiquetas `<style>` al registrar la pulsación y la política de seguridad del sitio (`style-src 'self'`) las rechaza. Radix UI Select no se probó en esta versión: sobre él no se afirma nada.
- **Dentro de un diálogo** la lista se monta en el `<dialog>` (afuera quedaría inerte) y se muestra en la capa superior (`popover`): ni el scroll, ni `overflow: hidden`, ni `container-type` de la caja que la contiene la recortan o la corren.
- **Con pantalla táctil** (`pointer: coarse`) el mismo componente usa el `<select>` del teléfono, con el campo cerrado igual. El motivo de las no disponibles va entre paréntesis.
- **Borde de 1,5 px:** Chrome lo dibuja de 1 px; Safari, entero.
- **Texto de error:** `--dirty` mezclado con 15 % de `--ink`, como los demás avisos, para llegar al contraste que pide un texto de 11,5 px.

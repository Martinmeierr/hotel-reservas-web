# Diálogos

Todos usan `src/componentes/Dialogo.tsx`: cabecera y pie fijos, y el cuerpo (`.mdl-b`) es lo único que se desplaza. Los tamaños son `m` (640), `l` (1120) y la confirmación `s` (440). Las columnas dependen del ancho de la ventana, no del de la pantalla: 6, 4, 2 o 1.

## Estados

| Estado | Cómo se llega | El resto de la página |
|---|---|---|
| Centrada | Al abrir, «Agrandar» o doble clic en la cabecera | Bloqueada y oscurecida |
| Movida | Arrastrando la cabecera (botón principal, más de 4 px) | Se usa |
| Achicada | «Achicar»: 440 px acoplada arriba a la derecha | Se usa |
| Minimizada | «Minimizar»: barra de 56 px abajo a la derecha (en el celular, a lo ancho) | Se usa |

- En el celular (hasta 600 px) sólo existe «Minimizar». Si el navegador se angosta con la ventana corrida, pasa a pantalla completa.
- Movida o achicada se estira desde la esquina (con mouse; con el dedo no).
- Arrastrando, estirando o al angostar el navegador puede asomar por los costados y por abajo mientras queden 120 px de cabecera a la vista (por la izquierda, además de los botones, para poder volver a agarrarla); por arriba, no. Al achicarla con el botón y al abrirse entra entera. Del lado izquierdo lo que asoma son sobre todo los botones: para volver a agarrarla queda el margen de la derecha.
- Con 400 px de alto o menos (zoom grande) no hay cabecera y pie fijos: se desplaza la caja entera.
- El lugar y el tamaño se recuerdan por tipo de diálogo mientras dura la sesión. Minimizada no se recuerda.
- Cambiar de estado no desmonta el formulario: se conservan valores, desplazamiento y foco.
- Escape cierra primero la lista abierta. Movida o achicada, sólo si el foco está en la ventana.
- Imprimir con la ventana movida, achicada o minimizada no la incluye. El comprobante se imprime con sus botones.

## Cerrar y abrir otra

- Si se cambió algo respecto de como estaba, cerrar (✕, «Cancelar» o Escape) pregunta «Seguir cargando» o «Descartar». Lo que propone el sistema no cuenta.
- Hay una sola ventana. Con algo cargado, guardando, o siendo un alta cuando se pide otra, no se reemplaza: se restaura y, si se pidió otra cosa, un aviso lo dice.
- Guardar y ver el comprobante no pregunta. «Editar», «Ver comprobante», «Cambiar de habitación», otra habitación del grupo y «Volver» preguntan si descartarían algo a medio cargar.
- «Salir» con una ventana abierta hace la misma pregunta; si está guardando, avisa y no sale. Si vence la sesión, se cierra sin preguntar.
- «Horarios de la reserva» se abre desde el detalle y vuelve a él. Si el horario se pisa con otra reserva, ahí y en el formulario el pie pasa a ser la pregunta: «Cambiar la hora», «Ver la otra reserva» (que avisa si descartaría algo) y «Guardar igual», que no responde en el primer medio segundo para que un doble toque en «Guardar» no conteste solo.
- La seña se edita dentro de la ventana del detalle, sin otra encima. Lo escrito cuenta como cargado: no lo pisa un refresco, y mientras guarda no se cierra.
- Con un check-in, check-out, cancelación, pago, anulación, mudanza o cambio de habitación en camino, el diálogo no se cierra ni se reemplaza hasta la respuesta. Un pago que quedó en duda sí se puede cerrar: queda guardado aparte.
- Un guardado sin respuesta deja su aviso en el pie y en la barra hasta que otro guardado tenga respuesta, y la pregunta de descartar dice que no se sabe si se guardó.
- El cambio de día no corre las fechas elegidas a mano o desde la planilla.

## Casillero de la planilla con «Nueva reserva» abierta

Completa el formulario abierto en vez de abrir otro. Si estaba minimizado, lo restaura.

| Situación | Resultado |
|---|---|
| Una sola habitación | Pone Habitación y Entrada; Salida se corre y conserva las noches |
| Varias y alguna sin elegir | Completa sólo la primera sin elegir; las fechas no se tocan |
| Varias, todas elegidas, o la habitación ya está | No cambia nada y avisa |
| Guardando | No cambia nada y avisa |
| Editando una reserva | Vale la regla de una sola ventana |

La designación y el Pax calculado se comportan como al elegir la habitación en el desplegable. El final de un arrastre o de un desplazamiento no cuenta como clic. El botón «Nueva reserva» sólo restaura.

## Auditoría

Medidas en Chromium sobre macOS, ancho × alto en px. En el celular (390×760) todos ocupan 390×760. «Desplaza» indica cuánto se desplaza el cuerpo.

| Diálogo | Tamaño | 1366×640 | 1920×950 | 2560×1310 | 1024×680 | Desplaza |
|---|---|---|---|---|---|---|
| Nueva reserva | l | 1120×580 | 1120×580 | 1120×580 | 976×632 | Sólo en 1024 y celular |
| Nueva reserva, dos habitaciones | l | 1120×580 | 1120×580 | 1120×580 | 976×632 | 1024 y celular |
| Nueva reserva, todo abierto | l | 1120×592 | 1120×663 | 1120×663 | 976×632 | 1366, 1024 y celular |
| Editar reserva | l | 1120×580 | 1120×580 | 1120×580 | 976×632 | 1024 (104 px) y celular |
| Detalle de reserva | m | 640×592 | 640×718 | 640×718 | 640×632 | 1366 (125 px), 1024 (85 px) y celular |
| Cambiar de habitación | m | 640×296 | 640×296 | 640×296 | 640×296 | No |
| Comprobante | l | 1120×555 | 1120×555 | 1120×555 | 976×555 | No |
| Tipos de habitación | l | 1120×425 | 1120×425 | 1120×425 | 976×444 | No, con cuatro tipos |
| Editar habitación | m | 640×333 | 640×333 | 640×333 | 640×333 | No |
| Editar habitación, creando un tipo | m | 640×411 | 640×411 | 640×411 | 640×411 | No |
| Bloquear por fechas | m | 640×411 | 640×411 | 640×411 | 640×411 | No |
| Ver bloqueo | m | 640×173 | 640×173 | 640×173 | 640×173 | No |
| Cambiar contraseña | m | 640×456 | 640×456 | 640×456 | 640×456 | No |
| Importar desde Excel | l | 1120×250 | 1120×250 | 1120×250 | 976×250 | No |

Ventana con «Nueva reserva» de una habitación (entre paréntesis, la parte de la página que queda sin tapar):

| Estado | 1366×640 | 1920×950 | 2560×1310 | 1024×680 |
|---|---|---|---|---|
| Centrada | 1120×580 (26 %) | 1120×580 (64 %) | 1120×580 (81 %) | 976×632 (11 %) |
| Movida | 1120×580 (26 %) | 1120×580 (64 %) | 1120×580 (81 %) | 976×648 (9 %) |
| Achicada | 440×608 (69 %) | 440×918 (78 %) | 440×1079 (86 %) | 440×648 (59 %) |
| Minimizada | 366×56 | 366×56 | 366×56 | 366×56 |

Las pruebas están en `e2e/modales.spec.ts` (tamaños, columnas, desplazamiento, accesibilidad clara y oscura) y `e2e/ventana.spec.ts` (estados y casillero; en macOS también en WebKit) y `pruebas/ventana.test.tsx` (lo que no se puede perder ni duplicar). Con `MUESTRAS=<carpeta>` guardan capturas e imprimen las medidas.

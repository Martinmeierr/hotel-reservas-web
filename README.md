# Hotel · Reservas (web)

Interfaz del sistema interno de reservas: tablero del día, planilla continua por rango de fechas, reservas, limpieza, cobros y habitaciones. React + TypeScript + Vite, sin servidor propio: habla con la API por HTTP.

## Correrlo

Hace falta Node 22.18 o más nuevo.

```bash
npm ci
cp .env.example .env.local   # dirección de la API
npm run dev                  # http://localhost:5173
```

Sin la API a mano, hay una versión simulada en memoria con datos inventados (contraseña `12345`):

```bash
npm run simulado -- --semilla
```

## Pruebas

| Comando | Qué corre |
|---|---|
| `npm run typecheck` · `npm run lint` | Tipos y estilo |
| `npm test` | Lógica y componentes (Vitest) |
| `npm run e2e` | Flujos completos contra la **API real**: levanta `../hotel-reservas-api` con una base `hotel_e2e` recién creada. Otra carpeta: `HOTEL_API_DIR`. Con otra corrida en marcha: `HOTEL_PUERTO_API`, `HOTEL_PUERTO_WEB` y `HOTEL_BASE_E2E` |
| `npm run e2e:simulado` | Los mismos flujos contra el servidor simulado |
| `node e2e/capturas.ts <url> <carpeta>` | Pantallazos de todas las pantallas |

La primera vez: `npx playwright install chromium webkit`. Los e2e del comprobante leen los PDF con poppler (`brew install poppler`); con `MUESTRAS=carpeta` dejan ahí las capturas y los PDF.

## Publicarlo

`.github/workflows/deploy.yml` compila y publica en GitHub Pages con cada push a `main`. En *Settings → Secrets and variables → Actions → Variables* van:

- `VITE_API_URL`: dirección de la API, sin barra final.
- `VITE_BASE`: `/nombre-del-repo/`.

La API tiene que aceptar el origen de Pages en `HOTEL_ORIGENES`.

## Para tener en cuenta

- **Las fechas** son texto `AAAA-MM-DD` y «hoy» viene siempre de la API. Es la fecha del calendario de Buenos Aires y cambia a las 00:00 (`fecha` es la misma, se mantiene por compatibilidad). Con `madrugada`, de 00:00 a 6:00, el alta propone la noche que está terminando. El linter no deja usar el reloj del navegador.
- **La plata** va en pesos enteros. El precio total de la estadía se escribe siempre a mano (la tarifa es una referencia interna) y no se recalcula solo.
- **La seña** se corrige o se quita desde el detalle («Editar seña»), mandando la que se veía al empezar: si otra persona la cambió, no se pisa.
- **Los horarios**: sin hora cargada vale la habitual (entra 14:00, sale 10:00). Entrar antes o salir después es especial, y lo decide sólo `src/lib/horarios.ts`. Lo que se cobra por eso (`adicional`) va aparte del precio y suma al saldo. Si se pisa con otra reserva de la misma habitación no se guarda: se pregunta, y se puede guardar igual.
- **El comprobante** no lleva número de habitación, de comprobante ni Pax, tampoco en el nombre del archivo. Hay una hoja por cada par de fechas. La firma del hotel la da la API con sesión: no está en este repo y no tiene que estar.
- **El Pax** es un solo dato (no se imprime), y en un grupo es el de todas las habitaciones. Al designar una habitación como otro tipo se completa con las personas de ese tipo (las que no se designan cuentan por su capacidad); lo que se escribe después a mano vale y sólo lo pisa designar de nuevo. Quitar la designación vacía el que había puesto ella. Se puede dejar vacío siempre. Las reglas están en `src/lib/pax.ts`.
- **La validación de la pantalla es una ayuda**: la que vale es la de la base.
- **Este repo es público**: nada de datos de huéspedes, claves ni direcciones internas.

```
src/api         cliente HTTP, tipos del contrato y consultas
src/lib         fechas, plata, planilla, comprobante y Excel, sin React
src/pantallas   una por módulo
src/dialogos    alta, detalle, cambio de habitación, importar…
pruebas         Vitest
e2e             Playwright y servidor simulado
```

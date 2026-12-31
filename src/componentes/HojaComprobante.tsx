import type { ReactNode } from 'react'
import logo from '../estilos/logo.webp'
import { HOTEL, letraHabitacion, type Comprobante, type Renglon } from '../lib/comprobante.ts'

/* Medidas y colores: docs/comprobante.pdf del repo de la API. En píxeles, como la especificación: 794 × 374 = 210 × 99 mm. */
export const ANCHO = 794

const Dato = ({ k, v }: { k: string; v: string }) => <div className="cmp-row"><span className="k">{k}</span><span className="v">{v}</span></div>
const Dia = ({ k, fecha, hora }: { k: string; fecha: string; hora: string }) => (
  <div className="cmp-row"><span className="k is-date is-strong">{k}</span><span className="v">{fecha}</span><span className="k is-hora">Hora</span><span className="v is-time">{hora}</span></div>
)
const Importe = ({ k, r, clase = '', importe = '' }: { k: ReactNode; r: Renglon; clase?: string; importe?: string }) => (
  <div className="cmp-row">{k}<span className={`v ${clase}`}>{r.texto}</span><span className={`v is-amount ${importe}`}>{r.importe}</span></div>
)

export function HojaComprobante({ c }: { c: Comprobante }) {
  // Una nota por columna: abajo de las filas hay lugar para un solo renglón.
  const [izquierda, derecha] = c.aclaracion ? [c.sinContar, c.aclaracion] : ['', c.sinContar]
  const { tamano, renglones } = letraHabitacion(c.habitacion)
  return (
    <article className="cmp" aria-label={`Comprobante ${c.numero}`}>
      <header className="cmp-head">
        <img className="cmp-logo" src={logo} alt={HOTEL.nombre} width={52} height={52} />
        <div className="cmp-id"><h3>{HOTEL.nombre}</h3><span>{`${HOTEL.localidad} · Comprobante de reserva N° ${c.numero}`}</span></div>
        <div className="cmp-boxes">
          <div className="cmp-box is-hab"><small>HAB. N°</small>{renglones.map((t) => <b key={t} style={{ fontSize: tamano }}>{t}</b>)}</div>
          <div className="cmp-box"><small>PAX</small><b className={c.pax ? undefined : 'is-empty'}>{c.pax}</b></div>
        </div>
      </header>
      <div className="cmp-rule" />
      <div className="cmp-body">
        <section className="cmp-col">
          <Dato k="Nombre" v={c.nombre} />
          <Dato k="Apellido" v={c.apellido} />
          <Dato k="Fecha de nacimiento" v={c.nacimiento} />
          <Dato k="Pasaporte / DNI" v={c.documento} />
          <Dato k="Tel. celular" v={c.telefono} />
          <Dato k="Coche patente N°" v={c.patente} />
          {izquierda && <span className="cmp-nota">{izquierda}</span>}
        </section>
        <section className="cmp-col is-stay">
          <Dia k="ENTRADA" fecha={c.entrada} hora={c.horaEntrada} />
          <Dia k="SALIDA" fecha={c.salida} hora={c.horaSalida} />
          <Importe k={<span className="k">Desayuno</span>} r={c.desayuno} importe="is-soft" />
          <Importe k={<span className="k">Estacionamiento</span>} r={c.estacionamiento} importe="is-soft" />
          <Importe k={<span className="k">Precio habitación</span>} r={c.precio} />
          <Importe k={<span className="k is-strong">Seña o depósito</span>} clase="is-soft" r={{ texto: `Saldo ${c.saldo}`, importe: c.sena }} />
          {derecha && <span className="cmp-nota">{derecha}</span>}
        </section>
      </div>
      <div className="cmp-sign">
        <div className="line"><span>FIRMA</span><i /></div>
        <div className="cmp-total"><small>TOTAL</small><b>{c.total}</b>{c.pagado && <small>PAGADO</small>}</div>
      </div>
      <footer className="cmp-foot"><span>{HOTEL.pie}</span><span>Documento no válido como factura</span></footer>
      {c.cancelada && <strong className="cmp-sello">CANCELADA</strong>}
    </article>
  )
}
